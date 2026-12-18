#!/usr/bin/env bash
# screenpipe — AI that knows everything you've seen, said, or heard
# https://screenpipe.com

set -euo pipefail

# Resolves an Azure (location, vm_size) pair with verified vCPU quota, VM family
# quota, x64 architecture, PremiumIO support, and zero capacity restrictions
# BEFORE creating resource groups or uploading immutable task blobs.
#
# Usage:
#   select-vm-placement.sh [--image-id <gallery-image-version-id>]
# Prints "<location> <vm_size>" on stdout.

image_id=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --image-id)
      image_id="${2:-}"
      shift 2
      ;;
    *)
      printf 'unknown argument: %s\n' "$1" >&2
      exit 1
      ;;
  esac
done

subscription_id="${AZURE_SUBSCRIPTION_ID:-$(az account show --query id --output tsv)}"

candidate_locations=()
if [[ -n "${AZURE_LOCATION:-}" ]]; then
  candidate_locations=("$AZURE_LOCATION")
elif [[ -n "$image_id" ]]; then
  while IFS= read -r region_raw; do
    [[ -z "$region_raw" ]] && continue
    normalized="$(printf '%s' "$region_raw" | tr '[:upper:]' '[:lower:]' | tr -d ' ')"
    candidate_locations+=("$normalized")
  done < <(az sig image-version show --ids "$image_id" --query 'publishingProfile.targetRegions[].name' --output tsv)
else
  candidate_locations=(westus2 northcentralus westus eastus2 centralus)
fi

if [[ "${#candidate_locations[@]}" -eq 0 ]]; then
  printf 'no candidate Azure regions found\n' >&2
  exit 1
fi

if [[ -n "${AZURE_VM_SIZE:-}" ]]; then
  candidate_sizes_json="$(jq -nc --arg s "$AZURE_VM_SIZE" '[$s]')"
else
  candidate_sizes_json='[
    "Standard_D16s_v5",
    "Standard_D16s_v6",
    "Standard_D16as_v5",
    "Standard_D16as_v6",
    "Standard_D16s_v7",
    "Standard_D16as_v7",
    "Standard_D16ds_v5",
    "Standard_D16ds_v6",
    "Standard_D16ads_v5",
    "Standard_D16ads_v6"
  ]'
fi

for loc in "${candidate_locations[@]}"; do
  usage_json="$(az vm list-usage --subscription "$subscription_id" --location "$loc" --output json 2>/dev/null || true)"
  if [[ -z "$usage_json" ]]; then
    printf '[placement] skipping %s: could not query compute usage\n' "$loc" >&2
    continue
  fi

  free_cores="$(jq -r '(.[] | select(.name.value == "cores") | ((.limit | tonumber) - (.currentValue | tonumber))) // 0' <<<"$usage_json")"
  if (( free_cores < 16 )); then
    printf '[placement] skipping %s: insufficient regional vCPU quota (%s free, need 16)\n' "$loc" "$free_cores" >&2
    continue
  fi

  skus_url="https://management.azure.com/subscriptions/${subscription_id}/providers/Microsoft.Compute/skus?api-version=2021-07-01&\$filter=location%20eq%20'${loc}'"
  skus_json="$(az rest --method get --url "$skus_url" --output json 2>/dev/null || true)"
  if [[ -z "$skus_json" ]]; then
    printf '[placement] skipping %s: could not query compute SKUs\n' "$loc" >&2
    continue
  fi

  selected_size="$(jq -r \
    --argjson candidates "$candidate_sizes_json" \
    --argjson usage "$usage_json" '
      ($usage | map({key: (.name.value | ascii_downcase), value: ((.limit | tonumber) - (.currentValue | tonumber))}) | from_entries) as $free_by_family
      | (.value // [])
      | map(select(
          .resourceType == "virtualMachines"
          and ((.restrictions // []) | length == 0)
          and (any(.capabilities[]?; .name == "CpuArchitectureType" and .value == "x64"))
          and (any(.capabilities[]?; .name == "PremiumIO" and .value == "True"))
          and (($free_by_family[(.family | ascii_downcase)] // 0) >= 16)
        ))
      | map(.name) as $available
      | ($candidates | map(select(. as $c | $available | index($c) != null)) | .[0]) // empty
    ' <<<"$skus_json")"

  if [[ -n "$selected_size" ]]; then
    printf '[placement] selected location=%s vm_size=%s (%s regional vCPUs free)\n' "$loc" "$selected_size" "$free_cores" >&2
    printf '%s %s\n' "$loc" "$selected_size"
    exit 0
  fi
  printf '[placement] skipping %s: no unrestricted 16-vCPU x64 SKU with quota among candidates\n' "$loc" >&2
done

printf 'no Azure region had both >=16 free vCPUs and an available x64 16-vCPU SKU (checked: %s)\n' "${candidate_locations[*]}" >&2
exit 1

// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import React, { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { addRule, removeRule, type WindowRules } from "@/lib/settings/capture-filters";

const prefix = "Google Chrome::profile=";

export function ChromeProfileFilter({ rules, onChange }: {
	rules: WindowRules;
	onChange: (rules: WindowRules) => void;
}) {
	const [name, setName] = useState("");
	const rule = prefix + name.trim();
	const profiles = rules.ignored.filter((r) => r.toLowerCase().startsWith(prefix.toLowerCase()));
	const duplicate = profiles.some((r) => r.toLowerCase() === rule.toLowerCase());
	const invalid = name.trim().includes(" - ");

	return (
		<div className="space-y-2">
			<label htmlFor="chrome-profile-name" className="text-xs font-medium">
				Skip Chrome profiles
			</label>
			<p id="chrome-profile-help" className="text-xs text-muted-foreground">
				Use the exact profile name shown by Chrome. Update it here if you rename it.
				While a rule is active, Chrome windows without a recognizable profile are also skipped.
			</p>
			<form className="flex gap-2" onSubmit={(event) => {
				event.preventDefault();
				if (!name.trim() || duplicate || invalid) return;
				onChange(addRule(rules, rule, "ignored"));
				setName("");
			}}>
				<Input id="chrome-profile-name" aria-describedby="chrome-profile-help"
					className="h-8 text-xs" placeholder="Personal" value={name}
					onChange={(event) => setName(event.target.value)} />
				<Button type="submit" size="sm" variant="outline"
					disabled={!name.trim() || duplicate || invalid}>Skip profile</Button>
			</form>
			{invalid && <p className="text-xs">Chrome profiles containing “ - ” can't be distinguished.</p>}
			{profiles.map((raw) => (
				<div key={raw} className="flex items-center justify-between gap-2 text-xs">
					<span className="truncate">{raw.slice(prefix.length)}</span>
					<Button type="button" size="sm" variant="ghost"
						aria-label={`Remove ${raw.slice(prefix.length)}`}
						onClick={() => onChange(removeRule(rules, raw, "ignored"))}>Remove</Button>
				</div>
			))}
		</div>
	);
}

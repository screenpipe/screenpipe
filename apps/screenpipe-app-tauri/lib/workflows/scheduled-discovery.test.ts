// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { beforeEach, describe, expect, it, vi } from "vitest";
import { localFetch } from "@/lib/api";
import { commands } from "@/lib/utils/tauri";
import { WORKFLOW_TASKS } from "./task-names";
import { latestWorkflowJob, disableWorkflowTasks, stopWorkflowJob, ensureWorkflowTask, enableWorkflowTask, loadWorkflowTaskSetup, getWorkflowJob, startWorkflowJob, saveWorkflowCorrections, saveWorkflowFeedback, saveWorkflowAnswers, loadScheduledCatalog } from "./scheduled-discovery";
import { fixtureWorkflowAnalysis } from "@screenpipe/workflows-ui/fixture";
vi.mock("@/lib/api", () => ({localFetch:vi.fn()}));
vi.mock("@/lib/utils/tauri", () => ({ commands: { getBootPhase: vi.fn() } }));
vi.mock("@/lib/workflows/rollout", () => ({requireWorkflowsRollout:vi.fn(),syncWorkflowsRollout:vi.fn().mockResolvedValue(undefined)}));
const fetchMock = vi.mocked(localFetch);
const response = (data:unknown,status=200) => new Response(JSON.stringify(data),{status});
const end = "2026-09-19T12:00:00Z";
const readyBootPhase = { phase: "ready", message: null, error: null, sinceEpochSecs: 0, cpuCompatMode: false };
let ws:any, executions:Record<string,any>, enabled:Map<string,boolean>, catalog:any;
beforeEach(() => {
  fetchMock.mockReset();
  vi.mocked(commands.getBootPhase).mockReset();
  vi.mocked(commands.getBootPhase).mockResolvedValue(readyBootPhase);
  ws = {cycle:{status:"running",end,finished:{}},drafts:{}};
  executions = {};
  enabled = new Map(WORKFLOW_TASKS.map(task=>[task,true]));
  catalog = {analyzedAt:"2026-09-18T12:00:00Z",checkedThrough:"2026-09-18T12:00:00Z"};
  fetchMock.mockImplementation(async (path,init)=>{
    const url=String(path);
    if(url.endsWith("/install")) return response({installed:false});
    if(url==="/workflows/catalog") return response(catalog);
    if(url==="/workflows/workspace") return response({revision:1,cycle:ws.cycle});
    if(url.startsWith("/workflows/workspace?")) return response({workspace:ws,ready:url.endsWith("workflow-review")});
    if(url==="/workflows/corrections") return response({success:true});
    const task = WORKFLOW_TASKS.find(task=>url.startsWith(`/pipes/${task}`));
    if(!task) return response({error:"Not installed"},404);
    if(url.endsWith("/enable")) {enabled.set(task,JSON.parse(String(init?.body)).enabled);return response({success:true});}
    if(url.endsWith("/stop")) return response({success:true});
    if(url.endsWith("/run")) return response({execution_id:24});
    if(url.includes("/executions?")) return response({data:executions[task]?[executions[task]]:[]});
    return response({data:{config:{enabled:enabled.get(task),title:task}}});
  });
});
describe("workflow agent workspace adapter",()=>{
  it("installs four templates without opting into background AI",async()=>{
    await ensureWorkflowTask();expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls.every(([path])=>String(path).endsWith("/install"))).toBe(true);
  });
  it("coalesces updates with any running agent",async()=>{
    executions["workflow-deepen"]={id:23,status:"running",started_at:end};
    expect(await startWorkflowJob()).toMatchObject({id:"workflow-deepen:23",status:"processing"});
    expect(fetchMock.mock.calls.some(([path])=>String(path).endsWith("/run"))).toBe(false);
  });
  it("starts or resumes a fixed request then runs ready review work",async()=>{
    expect(await startWorkflowJob()).toMatchObject({id:"workflow-review:24"});
    const calls=fetchMock.mock.calls.map(([path])=>String(path));
    expect(calls.indexOf("/workflows/workspace")).toBeLessThan(calls.indexOf("/pipes/workflow-review/run"));
  });
  it("resumes all ready agents without waiting for a previously acknowledged event",async()=>{
    const original=fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async(path,init)=>{
      if(String(path).startsWith("/workflows/workspace?")) return response({workspace:ws,ready:["workflow-discover","workflow-maintain"].some(task=>String(path).endsWith(task))});
      return original(path,init);
    });
    await startWorkflowJob();
    expect(fetchMock.mock.calls.filter(([path])=>String(path).endsWith("/run")).map(([path])=>path)).toEqual([
      "/pipes/workflow-discover/run","/pipes/workflow-maintain/run",
    ]);
  });
  it("tracks a scheduler execution that wins the manual-start race",async()=>{
    const original=fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async(path,init)=>{
      if(String(path).endsWith("/run")) {
        executions["workflow-review"]={id:25,status:"running",started_at:end};
        return response({error:"Pipe is already running"});
      }
      return original(path,init);
    });
    expect(await startWorkflowJob()).toMatchObject({id:"workflow-review:25"});
  });
  it("keeps start failures visible when no active execution was persisted",async()=>{
    const original=fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async(path,init)=>String(path).endsWith("/run")
      ? response({error:"Execution storage unavailable"}) : original(path,init));
    await expect(startWorkflowJob()).rejects.toThrow("Execution storage unavailable");
  });
  it("preserves a disabled role until explicit opt-in",async()=>{
    enabled.set("workflow-maintain",false);
    expect(await loadWorkflowTaskSetup()).toMatchObject({enabled:false});
    await expect(startWorkflowJob()).rejects.toThrow("Enable workflow tasks");
    await enableWorkflowTask();expect(await loadWorkflowTaskSetup()).toMatchObject({enabled:true});
  });
  it("stops this cycle before cancelling all roles, preserving schedule preferences",async()=>{
    enabled.set("workflow-maintain",false);
    const before=new Map(enabled);
    await stopWorkflowJob();
    expect(fetchMock.mock.calls[0][0]).toBe("/workflows/workspace");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({action:"pause",task:"workflow-discover"});
    expect(fetchMock.mock.calls.slice(1).map(([path])=>path)).toEqual(WORKFLOW_TASKS.map(t=>`/pipes/${t}/stop`));
    expect(enabled).toEqual(before);
  });
  it("attempts every cancellation even when one runner fails to stop",async()=>{
    const original=fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async(path,init)=>String(path)==="/pipes/workflow-discover/stop"
      ? response({error:"Runner unavailable"},500) : original(path,init));
    await expect(stopWorkflowJob()).rejects.toThrow("Runner unavailable");
    expect(fetchMock.mock.calls.filter(([path])=>String(path).endsWith("/stop"))).toHaveLength(4);
    expect([...enabled.values()].every(Boolean)).toBe(true);
  });
  it("does not change tasks when persisting the pause fails",async()=>{
    fetchMock.mockResolvedValueOnce(response({error:"Save failed"},500));
    await expect(stopWorkflowJob()).rejects.toThrow("Save failed");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("reports a persisted stop after restart instead of an old agent failure",async()=>{
    ws.cycle.status="paused";
    executions["workflow-review"]={id:26,status:"cancelled",started_at:end};
    expect(await getWorkflowJob("workflow-review:26")).toMatchObject({status:"incomplete",message:"Update stopped. Resume to continue from saved progress."});
  });
  it("never treats an old catalog as completion of a fresh request",async()=>{
    ws.cycle.status="complete";
    expect(await getWorkflowJob("old-job")).toMatchObject({status:"incomplete"});
  });
  it("accepts a verified no-change finish for the exact requested end",async()=>{
    ws.cycle.status="complete";catalog={analyzedAt:end,checkedThrough:end,changes:{created:0,updated:0}};
    expect(await getWorkflowJob("review:25")).toMatchObject({status:"complete",result:{changes:{created:0,updated:0}}});
  });
  it("partial publication remains incomplete until all drafts are resolved",async()=>{
    catalog={analyzedAt:end,checkedThrough:end,changes:{created:1,updated:0}};
    ws.drafts={pending:{status:"open"},published:{status:"published"}};
    expect(await getWorkflowJob("review:25")).toMatchObject({status:"incomplete",message:expect.stringContaining("1 workflow draft")});
  });
  it.each(["missing_output","timed_out","interrupted"])("surfaces %s even after an unrelated idle agent completes",async error=>{
    executions["workflow-discover"]={id:30,status:error==="timed_out"?error:"failed",error_type:error,started_at:end};
    executions["workflow-maintain"]={id:31,status:"completed",started_at:end};
    expect(await getWorkflowJob("workflow-maintain:31")).toMatchObject({id:"workflow-discover:30",status:error==="interrupted"?"incomplete":"failed"});
  });
  it("does not resurrect failures from an older request",async()=>{
    executions["workflow-discover"]={id:20,status:"failed",started_at:"2026-09-18T12:00:00Z"};
    expect(await getWorkflowJob("legacy:20")).toMatchObject({status:"incomplete"});
  });
  it("idle readiness checks cannot keep an abandoned cycle preparing forever", async () => {
    executions["workflow-deepen"] = { id: 40, status: "completed", started_at: new Date().toISOString(), finished_at: new Date().toISOString() };
    expect(await getWorkflowJob("idle:40")).toMatchObject({ status: "incomplete" });
  });
  it("gives a recent durable handoff time to wake the next agent", async () => {
    ws.cycle.id = "current";
    ws.receipts = { "workflow-discover": { cycle: "current", savedAt: new Date().toISOString() } };
    expect(await getWorkflowJob("saved:41")).toMatchObject({ status: "queued" });
    ws.receipts["workflow-discover"].cycle = "previous";
    expect(await getWorkflowJob("saved:41")).toMatchObject({ status: "incomplete" });
  });
  it.each([
    ["context_compaction", "Auto-compaction failed: 502", "could not prepare its next step", "context_compaction"],
    ["timeout", "execution timed out after 900s", "ran out of time", "timeout"],
    ["agent_error", "Request timed out.", "ran out of time", "timeout"],
    ["agent_error", "413 Your conversation is too long for the model's context window", "AI context limit", "context_length_exceeded"],
    ["workflow_allowance_paused", "quota hit", "paused to preserve AI allowance", "allowance_paused"],
    ["workflow_business_required", "free plan", "requires Business", "business_required"],
  ])("explains %s without exposing the raw provider error and attaches enumerated errorCode", async (error_type, error_message, message, expectedCode) => {
    executions["workflow-discover"] = { id: 42, status: "failed", started_at: end, error_type, error_message };
    const result = await getWorkflowJob("failed:42");
    expect(result).toMatchObject({ status: "failed", errorCode: expectedCode, message: expect.stringContaining(message) });
    expect(result.message).not.toContain(error_message);
  });
  it("saves only human corrections, never a stale full catalog",async()=>{
    catalog={analyzedAt:end,analysis:{workflows:[{id:"wf-a",title:"Changed elsewhere",userCorrection:"Old"}]}};
    await saveWorkflowCorrections({...catalog,analysis:{workflows:[{id:"wf-a",title:"Stale",userCorrection:"New"}]}});
    expect(JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body))).toEqual({id:"wf-a",correction:"New"});
  });
  it("saves feedback without starting an agent",async()=>{
    await saveWorkflowFeedback({...fixtureWorkflowAnalysis.analysis.workflows[0],id:"wf-a"},"Use Attio");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/workflows/corrections");
  });
  it("rejects missing identity and propagates failed saves",async()=>{
    const workflow={...fixtureWorkflowAnalysis.analysis.workflows[0],id:undefined};
    await expect(saveWorkflowFeedback(workflow,"Feedback")).rejects.toThrow("Refresh");
    fetchMock.mockResolvedValueOnce(response({error:"Workflow no longer exists"},404));
    await expect(saveWorkflowFeedback({...workflow,id:"deleted"},"Feedback")).rejects.toThrow("no longer exists");
  });
});


describe("catalog request lifecycle", () => {
  it("retries catalog loading after a database migration without an early HTTP read", async () => {
    vi.mocked(commands.getBootPhase).mockResolvedValueOnce({ ...readyBootPhase, phase: "migrating_database" });
    fetchMock.mockRejectedValueOnce(new TypeError("Connection unavailable"));

    await expect(loadScheduledCatalog()).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(response(fixtureWorkflowAnalysis));
    await expect(loadScheduledCatalog()).resolves.toEqual(fixtureWorkflowAnalysis);
  });

  it("preserves an opaque failure when the native engine is ready", async () => {
    const failure = new TypeError("Connection unavailable");
    fetchMock.mockRejectedValueOnce(failure);

    await expect(loadScheduledCatalog()).rejects.toBe(failure);
  });

  it("preserves a catalog read error after the native engine starts", async () => {
    fetchMock.mockResolvedValueOnce(response({ error: "workflow_catalog_unreadable" }, 503));

    await expect(loadScheduledCatalog()).rejects.toMatchObject({
      message: "workflow_catalog_unreadable", status: 503,
    });
  });

  it("preserves an HTTP startup failure even when the response has no JSON", async () => {
    fetchMock.mockResolvedValueOnce(new Response("Service unavailable", { status: 503 }));
    await expect(loadScheduledCatalog()).rejects.toMatchObject({ status: 503 });
  });

  it("bounds stalled requests and classifies timeouts for reconnect", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation((_path, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      }));
      const result = loadScheduledCatalog();
      const rejected = expect(result).rejects.toMatchObject({ name: "TimeoutError" });
      await vi.advanceTimersByTimeAsync(10_000);
      await rejected;
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
  it("propagates cancellation and cleans up its deadline", async () => {
    vi.useFakeTimers();
    try {
      let requestStarted!: () => void;
      const started = new Promise<void>(resolve => { requestStarted = resolve; });
      fetchMock.mockImplementation((_path, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        requestStarted();
      }));
      const controller = new AbortController();
      const result = loadScheduledCatalog(controller.signal);
      const rejected = expect(result).rejects.toMatchObject({ name: "AbortError" });
      await started;
      controller.abort();
      await rejected;
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});

it("uses the persisted update cycle across agent handoffs, resume and completion", async () => {
  ws.cycle.id = "cycle-a";
  executions["workflow-discover"] = { id: 1, status: "running", started_at: end };
  expect(await getWorkflowJob("workflow-discover:1")).toMatchObject({ id: "workflow-discover:1", cycleId: "cycle-a" });
  executions["workflow-discover"].status = "completed";
  executions["workflow-review"] = { id: 2, status: "running", started_at: end };
  expect(await getWorkflowJob("workflow-discover:1")).toMatchObject({ id: "workflow-review:2", cycleId: "cycle-a" });
  executions["workflow-review"].status = "completed";
  ws.cycle.status = "paused";
  expect(await getWorkflowJob("workflow-review:2")).toMatchObject({ status: "incomplete", cycleId: "cycle-a" });
  expect(await startWorkflowJob()).toMatchObject({ cycleId: "cycle-a" });
  ws.cycle.status = "complete";
  catalog = { analyzedAt: end, checkedThrough: end };
  expect(await getWorkflowJob("workflow-review:2")).toMatchObject({ status: "complete", cycleId: "cycle-a" });
  ws.cycle.id = "cycle-b";
  expect(await getWorkflowJob("workflow-review:2")).toMatchObject({ cycleId: "cycle-b" });
});


describe("workflow schedule group", () => {
  it("reads existing settings without installing or requiring a new access grant", async () => {
    await loadWorkflowTaskSetup();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(WORKFLOW_TASKS.map(task => `/pipes/${task}`));
  });
  it("turns off only the four workflow schedules without stopping a manual run", async () => {
    await disableWorkflowTasks();
    expect([...enabled.values()]).toEqual([false,false,false,false]);
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(WORKFLOW_TASKS.map(task => `/pipes/${task}/enable`));
  });
  it("tries all four when a disable fails and reports the partial result", async () => {
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (path, init) => String(path) === "/pipes/workflow-review/enable"
      ? response({error:"offline"},503) : original(path,init));
    await expect(disableWorkflowTasks()).rejects.toThrow("Could not turn off");
    expect([...enabled.values()]).toEqual([false,false,true,false]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
  it("does not install missing tasks to turn them off", async () => {
    fetchMock.mockResolvedValue(response({error:"missing"},404));
    await disableWorkflowTasks();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

it("treats missing schedules as off without writing on a settings read", async () => {
  fetchMock.mockResolvedValue(response({error:"missing"},404));
  const setup = await loadWorkflowTaskSetup();
  expect(setup.enabled).toBe(false);
  expect(setup.tasks).toHaveLength(4);
  expect(fetchMock.mock.calls.every(([, init]) => !init?.method)).toBe(true);
});
it("bounds stalled schedule reads so the UI can retry", async () => {
  vi.useFakeTimers();
  try {
    fetchMock.mockImplementation((_path, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }));
    const pending = expect(loadWorkflowTaskSetup()).rejects.toMatchObject({name:"AbortError"});
    await vi.advanceTimersByTimeAsync(10_000);
    await pending;
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});

 it("saves question answers with a revision guard through the existing correction writer", async () => {
   const workflow = { ...fixtureWorkflowAnalysis.analysis.workflows[0], id: "wf-a", revision: 7 };
   const saved = { ...workflow, revision: 8, userCorrection: "Reviewed answer" };
   fetchMock.mockResolvedValueOnce(response({ success: true, workflow: saved }));
   expect(await saveWorkflowAnswers(workflow, "Reviewed answer")).toEqual(saved);
   expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ id: "wf-a", correction: "Reviewed answer", expected_revision: 7, changes: {} });
   fetchMock.mockResolvedValueOnce(response({ error: "Workflow changed" }, 409));
   await expect(saveWorkflowAnswers(workflow, "Another answer")).rejects.toMatchObject({ status: 409 });
 });

it("polls each role once without reloading the completed catalog", async () => {
  ws.cycle.status = "complete";
  executions["workflow-review"] = { id: 25, status: "completed", started_at: end };
  expect(await latestWorkflowJob()).toMatchObject({ status: "complete" });
  expect(fetchMock.mock.calls.filter(([path]) => String(path).includes("/executions?"))).toHaveLength(4);
  expect(fetchMock.mock.calls.some(([path]) => path === "/workflows/catalog")).toBe(false);
});

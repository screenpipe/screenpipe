// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

export const WORKFLOW_TASKS = ["workflow-discover", "workflow-deepen", "workflow-review", "workflow-maintain"] as const;
export const RETIRED_WORKFLOW_TASKS = ["workflow-activity", "workflow-patterns", "workflow-procedures", "workflow-timing", "workflow-discovery"] as const;
export const LOCAL_WORKFLOW_TASKS = [...WORKFLOW_TASKS, ...RETIRED_WORKFLOW_TASKS] as const;

export function isLocalWorkflowTask(name: string | undefined): boolean {
  return LOCAL_WORKFLOW_TASKS.some(task => task === name);
}

import { extractStatusTransitions } from './JiraConnector.js';

const STORY_POINT_FIELDS = ['customfield_10016', 'customfield_10028', 'story_points'];

function extractStoryPoints(fields) {
  for (const field of STORY_POINT_FIELDS) {
    const val = fields[field];
    if (typeof val === 'number' && val >= 0) return val;
  }
  return 0;
}

function normaliseStatus(issue) {
  const category = issue.fields?.status?.statusCategory?.name ?? '';
  const map = { 'To Do': 'todo', 'In Progress': 'in_progress', Done: 'done' };
  return map[category] ?? issue.fields?.status?.name?.toLowerCase().replace(/\s+/g, '_') ?? 'unknown';
}

export function normaliseSprint(raw, boardId) {
  return {
    id: String(raw.id),
    name: raw.name ?? `Sprint ${raw.id}`,
    state: raw.state ?? 'unknown',
    startDate: raw.startDate ? new Date(raw.startDate) : null,
    endDate: raw.endDate ? new Date(raw.endDate) : null,
    boardId: String(boardId),
  };
}

export function normaliseTask(rawIssue, sprintId) {
  const fields = rawIssue.fields ?? {};
  const transitions = extractStatusTransitions(rawIssue);
  const status = normaliseStatus(rawIssue);

  let completedDate = fields.resolutiondate ? new Date(fields.resolutiondate) : null;
  if (!completedDate) {
    const done = [...transitions].reverse().find(
      (t) => t.toStatus?.toLowerCase() === 'done' || t.toStatus?.toLowerCase() === 'closed'
    );
    if (done) completedDate = done.timestamp;
  }

  return {
    task_id: rawIssue.key ?? String(rawIssue.id),
    sprint_id: String(sprintId),
    story_points: extractStoryPoints(fields),
    status,
    created_date: fields.created ? new Date(fields.created) : null,
    completed_date: completedDate,
    title: fields.summary ?? '',
    issue_type: fields.issuetype?.name ?? 'Unknown',
    transitions,
  };
}

export function normaliseTaskList(rawIssues, sprintId) {
  return rawIssues.map((i) => normaliseTask(i, sprintId));
}

export function normaliseSprintList(rawSprints, boardId) {
  return rawSprints.map((s) => normaliseSprint(s, boardId));
}

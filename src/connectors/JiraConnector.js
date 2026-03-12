import api, { route } from '@forge/api';

async function jiraGet(path) {
  const res = await api.asApp().requestJira(route`${path}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Jira API error ${res.status}: ${path}`);
  return res.json();
}

export async function fetchBoards() {
  const data = await jiraGet('/rest/agile/1.0/board?type=scrum&maxResults=50');
  return (data.values || []).map((b) => ({
    id: b.id,
    name: b.name,
    projectKey: b.location?.projectKey ?? null,
  }));
}

export async function fetchActiveSprint(boardId) {
  const data = await jiraGet(`/rest/agile/1.0/board/${boardId}/sprint?state=active&maxResults=1`);
  return data.values?.[0] ?? null;
}

export async function fetchCompletedSprints(boardId, limit = 5) {
  const data = await jiraGet(`/rest/agile/1.0/board/${boardId}/sprint?state=closed&maxResults=${limit}`);
  return (data.values || [])
    .sort((a, b) => new Date(b.endDate) - new Date(a.endDate))
    .slice(0, limit);
}

export async function fetchSprintIssues(sprintId) {
  let issues = [];
  let startAt = 0;
  const fields = 'summary,status,customfield_10016,created,resolutiondate,issuetype';
  while (true) {
    const data = await jiraGet(
      `/rest/agile/1.0/sprint/${sprintId}/issue?fields=${fields}&expand=changelog&startAt=${startAt}&maxResults=100`
    );
    issues = issues.concat(data.issues || []);
    if (issues.length >= data.total || !data.issues?.length) break;
    startAt += 100;
  }
  return issues;
}

export function extractStatusTransitions(issue) {
  const transitions = [];
  for (const history of issue.changelog?.histories || []) {
    for (const item of history.items || []) {
      if (item.field === 'status') {
        transitions.push({
          fromStatus: item.fromString,
          toStatus: item.toString,
          timestamp: new Date(history.created),
        });
      }
    }
  }
  return transitions.sort((a, b) => a.timestamp - b.timestamp);
}

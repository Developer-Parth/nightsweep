// Read-only GitHub access. The crew never writes to the repository during a
// shift: it produces proposals (labels + drafted replies) that a human applies
// in the morning. That keeps the overnight run free of any write credential.

const API = "https://api.github.com";

function headers(token) {
  const h = {
    accept: "application/vnd.github+json",
    "user-agent": "nightsweep/0.1",
    "x-github-api-version": "2022-11-28"
  };
  if (token) h.authorization = `Bearer ${token}`;
  return h;
}

export async function ghJson(path, { token, timeoutMs = 20000 } = {}) {
  const res = await fetch(`${API}${path}`, {
    headers: headers(token),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const remaining = res.headers.get("x-ratelimit-remaining");
  const reset = res.headers.get("x-ratelimit-reset");
  if (!res.ok) {
    const body = await res.text();
    const err = new Error(`github ${res.status} ${path}: ${body.slice(0, 200)}`);
    err.status = res.status;
    err.remaining = remaining;
    err.reset = reset;
    throw err;
  }
  return { data: await res.json(), remaining, reset };
}

/** Open issues (pull requests excluded), newest activity first. */
export async function listOpenIssues(repo, { since, token, maxPages = 3 } = {}) {
  const out = [];
  for (let page = 1; page <= maxPages; page++) {
    const qs = new URLSearchParams({
      state: "open",
      sort: "updated",
      direction: "desc",
      per_page: "100",
      page: String(page)
    });
    if (since) qs.set("since", since);
    const { data } = await ghJson(`/repos/${repo}/issues?${qs}`, { token });
    for (const it of data) {
      if (it.pull_request) continue;
      out.push({
        number: it.number,
        title: it.title,
        body: it.body || "",
        author: it.user?.login || "unknown",
        labels: (it.labels || []).map((l) => (typeof l === "string" ? l : l.name)),
        comments: it.comments,
        createdAt: it.created_at,
        updatedAt: it.updated_at,
        url: it.html_url
      });
    }
    if (data.length < 100) break;
  }
  return out;
}

export async function repoLabels(repo, { token } = {}) {
  const { data } = await ghJson(`/repos/${repo}/labels?per_page=100`, { token });
  return data.map((l) => l.name);
}

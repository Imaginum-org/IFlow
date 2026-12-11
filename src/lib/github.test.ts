import { test } from "node:test";
import assert from "node:assert/strict";
import { githubApiUrl, isPublicRepo, mapCommits, mapContributors, mapLanguages, mapRepo, mapWeekly, MAX_RESPONSE_BYTES, parseRepo, readJsonCapped } from "./github";

test("parseRepo accepts owner/name only", () => {
  assert.equal(parseRepo(" vercel/next.js "), "vercel/next.js");
  assert.equal(parseRepo("my-org/repo_name.v2"), "my-org/repo_name.v2");
  for (const bad of ["", null, "vercel", "a/b/c", "../x", "a/..", "a/.", "a b/c", "a/b?x=1", "a/b#x", "a_b/c", "a.b/c", "@evil.com/x", "a/b%2f", "https://github.com/a/b"]) {
    assert.equal(parseRepo(bad as string | null), null, String(bad));
  }
});

test("repo mapping is defensive and only keeps https links", () => {
  const r = mapRepo({ full_name: "a/b", stargazers_count: 3, html_url: "javascript:alert(1)", subscribers_count: 2 }, "a/b");
  assert.equal(r.stars, 3);
  assert.equal(r.watchers, 2);
  assert.equal(r.htmlUrl, "https://github.com/a/b");
  assert.equal(mapRepo(null, "a/b").forks, 0);
});

test("commits: first line of the message, at most 5", () => {
  const raw = Array.from({ length: 7 }, (_, i) => ({
    sha: `s${i}`,
    html_url: `https://github.com/a/b/commit/s${i}`,
    commit: { message: `fix ${i}\n\nbody`, author: { name: "Dev", date: "2026-12-01T00:00:00Z" } },
    author: { login: "dev", avatar_url: "https://avatars/x" },
  }));
  const c = mapCommits(raw, "a/b");
  assert.equal(c.length, 5);
  assert.deepEqual(c[0], { sha: "s0", message: "fix 0", authorName: "Dev", authorLogin: "dev", avatarUrl: "https://avatars/x", date: "2026-12-01T00:00:00Z", htmlUrl: "https://github.com/a/b/commit/s0" });
  assert.deepEqual(mapCommits({ message: "Not Found" }, "a/b"), []);
});

test("contributors skip entries without a login", () => {
  assert.deepEqual(mapContributors([{ type: "Anonymous" }, { login: "x", contributions: 4 }]).map((c) => c.login), ["x"]);
});

test("languages as percentages, top 5", () => {
  const l = mapLanguages({ TypeScript: 750, CSS: 250, Bad: "x" });
  assert.deepEqual(l, [{ name: "TypeScript", percent: 75 }, { name: "CSS", percent: 25 }]);
  assert.deepEqual(mapLanguages([]), []);
});

test("weekly stats: null while GitHub computes them, no mock data", () => {
  assert.equal(mapWeekly(202, {}), null);
  assert.equal(mapWeekly(500, [{ week: 1, total: 1 }]), null);
  assert.equal(mapWeekly(200, []), null);
  const w = mapWeekly(200, Array.from({ length: 52 }, (_, i) => ({ week: 1764460800 + i * 604800, total: i })));
  assert.equal(w!.length, 12);
  assert.equal(w![11].commits, 51);
});

test("requests can only go to https://api.github.com", () => {
  assert.equal(githubApiUrl("/repos/a/b").href, "https://api.github.com/repos/a/b");
  for (const bad of ["//evil.com/x", "https://evil.com/x", "http://api.github.com/x", "repos/a/b", "/\\evil.com"]) {
    assert.throws(() => githubApiUrl(bad), bad);
  }
});

test("only public repositories are shown", () => {
  assert.equal(isPublicRepo({ private: false, visibility: "public" }), true);
  assert.equal(isPublicRepo({ private: false }), true);
  assert.equal(isPublicRepo({ private: true, visibility: "private" }), false);
  assert.equal(isPublicRepo({ private: false, visibility: "internal" }), false);
  assert.equal(isPublicRepo({}), false);
  assert.equal(isPublicRepo(null), false);
});

test("response bodies are capped before parsing", async () => {
  assert.deepEqual(await readJsonCapped(new Response(JSON.stringify({ a: 1 }))), { a: 1 });
  const big = "x".repeat(MAX_RESPONSE_BYTES + 10);
  assert.equal(await readJsonCapped(new Response(JSON.stringify(big))), null);
  assert.equal(await readJsonCapped(new Response("not json")), null);
  const lying = new Response("{}", { headers: { "content-length": String(MAX_RESPONSE_BYTES * 4) } });
  assert.equal(await readJsonCapped(lying), null);
});

// ── fetchGithubOverview with a stubbed fetch ─────────────────────────────────
import { fetchGithubOverview, GithubError, GITHUB_CACHE_MS, GITHUB_STALE_MAX_MS } from "./github";

type Route = (url: URL) => Response;
async function withFetch<T>(route: Route, fn: (calls: string[]) => Promise<T>): Promise<T> {
  const calls: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    calls.push(url.href);
    return route(url);
  }) as typeof fetch;
  try {
    return await fn(calls);
  } finally {
    globalThis.fetch = real;
  }
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const publicRepo = (url: URL) => (url.pathname.split("/").length === 4 ? json({ full_name: url.pathname.slice(7), private: false, visibility: "public" }) : json([]));
const code = async (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof GithubError ? e.code : String(e)));

test("a private repository is refused as not_found: no other calls, nothing cached", async () => {
  await withFetch(() => json({ full_name: "acme/secret", private: true, visibility: "private" }), async (calls) => {
    assert.equal(await code(fetchGithubOverview("acme/secret")), "not_found");
    assert.equal(calls.length, 1, "only the /repos call");
    assert.equal(await code(fetchGithubOverview("acme/secret")), "not_found");
    assert.equal(calls.length, 2, "not served from cache");
  });
  await withFetch(() => json({ private: false, visibility: "internal" }), async () => {
    assert.equal(await code(fetchGithubOverview("acme/internal-one")), "not_found");
  });
});

test("missing and private look the same; other failures are generic 'unavailable'", async () => {
  await withFetch(() => json({ message: "Not Found" }, 404), async () => {
    assert.equal(await code(fetchGithubOverview("acme/missing")), "not_found");
  });
  await withFetch(() => json({ message: "boom" }, 500), async () => {
    assert.equal(await code(fetchGithubOverview("acme/down")), "unavailable");
  });
});

test("a public repository is fetched once and cached", async () => {
  await withFetch(publicRepo, async (calls) => {
    assert.equal(await code(fetchGithubOverview("acme/open")), "ok");
    assert.equal(calls.length, 5);
    assert.ok(calls.every((c) => c.startsWith("https://api.github.com/repos/acme/open")));
    await fetchGithubOverview("acme/open");
    assert.equal(calls.length, 5, "second call served from cache");
  });
});

test("redirects are followed only within api.github.com", async () => {
  await withFetch(
    (url) =>
      url.pathname === "/repos/acme/old-name"
        ? new Response(null, { status: 301, headers: { location: "https://api.github.com/repositories/42" } })
        : url.pathname === "/repositories/42"
          ? json({ full_name: "acme/new-name", private: false })
          : json([]),
    async (calls) => {
      assert.equal(await code(fetchGithubOverview("acme/old-name")), "ok");
      assert.ok(calls.includes("https://api.github.com/repositories/42"));
    },
  );
  await withFetch(() => new Response(null, { status: 302, headers: { location: "https://evil.example/steal" } }), async (calls) => {
    assert.equal(await code(fetchGithubOverview("acme/redirects-away")), "unavailable");
    assert.ok(calls.every((c) => c.startsWith("https://api.github.com/")), "never requested another host");
  });
});

test("stale copy while GitHub fails, but for at most an hour; never after the repo goes private", async () => {
  const t0 = 1_800_000_000_000;
  await withFetch(publicRepo, () => fetchGithubOverview("acme/flaky", t0));
  await withFetch(() => json({}, 503), async () => {
    assert.equal(await code(fetchGithubOverview("acme/flaky", t0 + GITHUB_CACHE_MS + 1)), "ok");
    assert.equal(await code(fetchGithubOverview("acme/flaky", t0 + GITHUB_STALE_MAX_MS + 1)), "unavailable");
  });
  await withFetch(publicRepo, () => fetchGithubOverview("acme/turns-private", t0));
  await withFetch(() => json({ private: true }), async () => {
    assert.equal(await code(fetchGithubOverview("acme/turns-private", t0 + GITHUB_CACHE_MS + 1)), "not_found");
  });
  await withFetch(() => json({}, 503), async () => {
    assert.equal(await code(fetchGithubOverview("acme/turns-private", t0 + GITHUB_CACHE_MS + 2)), "unavailable");
  });
});

test("'.' and '..' and other junk never reach GitHub", async () => {
  await withFetch(publicRepo, async (calls) => {
    for (const bad of ["acme/..", "acme/.", "../etc", "acme/a/b", "acme/x?y=1"]) {
      assert.equal(await code(fetchGithubOverview(bad)), "not_configured", bad);
    }
    assert.equal(calls.length, 0);
  });
});

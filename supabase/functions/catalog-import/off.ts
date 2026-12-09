// catalog-import, switched off. Deploy this over the real one (as index.ts) after a bulk
// import, so nobody can use it to make TMDB requests on MovieMarkey's key in between runs.
Deno.serve(() => new Response(JSON.stringify({ error: "catalog-import is off. See docs/adding-movies.md." }), {
  status: 410,
  headers: { "Content-Type": "application/json" },
}));

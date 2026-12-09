-- Each movie's TMDB number, so its card can link to its page on themoviedb.org.
-- Filled in with the poster (catalog-fill and the movies function).
alter table public.posters add column tmdb_id integer check (tmdb_id is null or tmdb_id > 0);

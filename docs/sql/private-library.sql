-- Run separately after confirming owner sign-in and Shortcut Prefer: return=minimal.
-- Keep the phone's pending INSERT policy. Only remove the old public SELECT policy.
begin;
drop policy "anon read reels" on public.saved_reels;
set local role anon;
do $$
begin
  if exists (select id from public.saved_reels) then
    raise exception 'Signed-out access remains. Inspect the other saved_reels policies.';
  end if;
end $$;
commit;

-- Verify the signed-in library and one real phone share after committing.
-- Emergency rollback restores public access. See policies-before-supabase-only.md.

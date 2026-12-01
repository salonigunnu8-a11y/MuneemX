-- =====================================================================
-- MuneemX — fix: photo uploads failed with "new row violates row-level
-- security policy". Storage returns the saved row after upload, which
-- needs a SELECT policy. Members can see their own workspace's folder.
-- =====================================================================
create policy product_images_select on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and (storage.foldername(name))[1] = public.my_tenant()::text);

BEGIN;

-- Register "Master PIC & Rombongan" under parent group "Promosi & Event" (menu_id = 35)
-- and grant access to non-cashier administrative/operational roles (Administrator = 1, Developer = 99).
DO $$
DECLARE
  v_parent_id INTEGER;
  v_menu_id   INTEGER;
BEGIN
  SELECT menu_id INTO v_parent_id
  FROM public.t_menu
  WHERE menu_id = 35
     OR (parent_id IS NULL AND LOWER(menu_name) LIKE '%promosi%')
  ORDER BY CASE WHEN menu_id = 35 THEN 0 ELSE 1 END, menu_id
  LIMIT 1;

  SELECT menu_id INTO v_menu_id
  FROM public.t_menu
  WHERE web_route = '/backoffice/promos?tab=pics'
     OR LOWER(COALESCE(form_name, '')) = 'frmmasterpic'
  LIMIT 1;

  IF v_menu_id IS NULL THEN
    SELECT COALESCE(MAX(menu_id), 0) + 1 INTO v_menu_id FROM public.t_menu;
    INSERT INTO public.t_menu (
      menu_id, parent_id, menu_name, menu_caption, menu_icon,
      menu_url, form_name, web_route, is_web_enabled,
      menu_order, is_active, created_at, created_by
    )
    VALUES (
      v_menu_id, v_parent_id, 'Master PIC & Rombongan', 'Master PIC & Rombongan', 'users',
      'Retail.frmMasterPIC', 'frmMasterPIC', '/backoffice/promos?tab=pics', TRUE,
      3, TRUE, NOW(), 'SYSTEM'
    );
  ELSE
    UPDATE public.t_menu
    SET
      parent_id      = COALESCE(v_parent_id, parent_id),
      menu_name      = 'Master PIC & Rombongan',
      menu_caption   = 'Master PIC & Rombongan',
      menu_url       = 'Retail.frmMasterPIC',
      form_name      = 'frmMasterPIC',
      web_route      = '/backoffice/promos?tab=pics',
      is_web_enabled = TRUE,
      is_active      = TRUE,
      updated_at     = NOW(),
      updated_by     = 'SYSTEM'
    WHERE menu_id = v_menu_id;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_class WHERE relkind = 'S' AND relname = 't_menu_menu_id_seq') THEN
    PERFORM setval('public.t_menu_menu_id_seq', COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1), TRUE);
  END IF;

  DELETE FROM public.t_role_menu_access
  WHERE menu_id = v_menu_id AND role_id IN (1, 99);

  INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
  SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE, NOW(), 'SYSTEM'
  FROM public.t_user_role r
  WHERE r.role_id IN (1, 99);
END $$;

COMMIT;

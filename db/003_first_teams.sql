-- The first team tree: chart S-HR-04 Rev.1, split into teams as the departments agreed in the December 2026 KPI review.
-- Titles only, no names. 30 units keep a register: 27 teams, and Production, Warehouse and Engineering as departments.
INSERT INTO org_revision (revision_no, source_doc, effective_from, status_code) VALUES (1, 'S-HR-04 Rev.1 and KPI review of December 2026', '2026-12-28', 'APPROVED');

INSERT INTO org_unit (code, name_en, name_th) VALUES
  ('STI', 'STI Precision', 'STI Precision'),
  ('PD', 'Production', 'ฝ่ายผลิต'),
  ('INJ', 'Injection', 'ฉีดพลาสติก'),
  ('INJ-TECH', 'Technician', 'ช่างเทคนิค'),
  ('INJ-MAT', 'Material', 'วัตถุดิบ (งานฉีด)'),
  ('INJ-CTRL', 'Production control', 'ควบคุมการผลิต'),
  ('INJ-STAFF', 'PD Staff', 'ธุรการฝ่ายผลิต'),
  ('NP', 'Next Process', 'Next Process'),
  ('NP-SCREEN', 'Screen', 'Screen'),
  ('NP-SPRAY', 'Spray', 'Spray'),
  ('NP-LPRINT', 'Local Printing', 'Local Printing'),
  ('NP-LASSY', 'Local Assembly', 'Local Assembly'),
  ('NP-SUISAKU', 'SUISAKU', 'SUISAKU'),
  ('NP-TAPC', 'TAP-C', 'TAP-C'),
  ('NP-NMB', 'Appearance NMB', 'ตรวจผิว NMB'),
  ('WH', 'Warehouse and Delivery', 'คลังสินค้าและจัดส่ง'),
  ('WH-MAT', 'Warehouse: Material', 'คลังวัตถุดิบ'),
  ('WH-SFG', 'Warehouse: Semi-FG', 'คลัง Semi-FG'),
  ('WH-FG', 'Warehouse: FG and delivery', 'คลัง FG และจัดส่ง'),
  ('WH-PACK', 'Warehouse: Packing', 'คลัง Packing'),
  ('EN', 'Engineering', 'วิศวกรรม'),
  ('EN-MAINT', 'Maintenance', 'ซ่อมบำรุง'),
  ('EN-MOLD', 'Mold Shop', 'Mold Shop'),
  ('QC', 'Quality (QC)', 'ควบคุมคุณภาพ (QC)'),
  ('GA', 'General Administration', 'บริหารทั่วไป'),
  ('ACC', 'Accounting & Finance', 'บัญชีและการเงิน'),
  ('PUR', 'Purchasing', 'จัดซื้อ'),
  ('HR', 'Human Resources', 'ทรัพยากรบุคคล'),
  ('CS', 'Customer Service', 'บริการลูกค้า'),
  ('PP', 'Production Planning', 'วางแผนการผลิต'),
  ('IT', 'IT', 'เทคโนโลยีสารสนเทศ (IT)'),
  ('DCC', 'Document Control', 'ควบคุมเอกสาร (DCC)'),
  ('SALES', 'Sales', 'ฝ่ายขาย'),
  ('INNO', 'Innovation', 'นวัตกรรม'),
  ('COST', 'Costing', 'ต้นทุน (Costing)'),
  ('SAFETY', 'Safety', 'ความปลอดภัย');

INSERT INTO org_placement (revision_id, unit_id, parent_unit_id, kind_code, is_staff, head_title, note, sort_order)
SELECT r.id, u.id, p.id, x.kind_code, x.is_staff, x.head_title, x.note, x.sort_order
FROM (
  SELECT 'STI' AS code, NULL AS parent, 'COMPANY' AS kind_code, 0 AS is_staff, NULL AS head_title, NULL AS note, 1 AS sort_order
  UNION ALL SELECT 'PD', 'STI', 'DEPARTMENT', 0, NULL, 'Head of the department list to confirm', 2
  UNION ALL SELECT 'INJ', 'PD', 'SECTION', 0, 'Production Manager', NULL, 3
  UNION ALL SELECT 'INJ-TECH', 'INJ', 'SUB_SECTION', 0, NULL, NULL, 4
  UNION ALL SELECT 'INJ-MAT', 'INJ', 'SUB_SECTION', 0, NULL, NULL, 5
  UNION ALL SELECT 'INJ-CTRL', 'INJ', 'SUB_SECTION', 0, NULL, NULL, 6
  UNION ALL SELECT 'INJ-STAFF', 'INJ', 'SUB_SECTION', 0, NULL, NULL, 7
  UNION ALL SELECT 'NP', 'PD', 'SECTION', 0, 'General Manager', NULL, 8
  UNION ALL SELECT 'NP-SCREEN', 'NP', 'SUB_SECTION', 0, NULL, NULL, 9
  UNION ALL SELECT 'NP-SPRAY', 'NP', 'SUB_SECTION', 0, NULL, NULL, 10
  UNION ALL SELECT 'NP-LPRINT', 'NP', 'SUB_SECTION', 0, NULL, NULL, 11
  UNION ALL SELECT 'NP-LASSY', 'NP', 'SUB_SECTION', 0, NULL, NULL, 12
  UNION ALL SELECT 'NP-SUISAKU', 'NP', 'SUB_SECTION', 0, NULL, NULL, 13
  UNION ALL SELECT 'NP-TAPC', 'NP', 'SUB_SECTION', 0, NULL, NULL, 14
  UNION ALL SELECT 'NP-NMB', 'NP', 'SUB_SECTION', 0, NULL, NULL, 15
  UNION ALL SELECT 'WH', 'STI', 'DEPARTMENT', 0, 'General Manager', NULL, 16
  UNION ALL SELECT 'WH-MAT', 'WH', 'SECTION', 0, NULL, NULL, 17
  UNION ALL SELECT 'WH-SFG', 'WH', 'SECTION', 0, NULL, NULL, 18
  UNION ALL SELECT 'WH-FG', 'WH', 'SECTION', 0, NULL, NULL, 19
  UNION ALL SELECT 'WH-PACK', 'WH', 'SECTION', 0, NULL, NULL, 20
  UNION ALL SELECT 'EN', 'STI', 'DEPARTMENT', 0, NULL, 'Head of the department list to confirm', 21
  UNION ALL SELECT 'EN-MAINT', 'EN', 'SECTION', 0, NULL, NULL, 22
  UNION ALL SELECT 'EN-MOLD', 'EN', 'SECTION', 0, NULL, NULL, 23
  UNION ALL SELECT 'QC', 'STI', 'DEPARTMENT', 0, NULL, NULL, 24
  UNION ALL SELECT 'GA', 'STI', 'DEPARTMENT', 0, NULL, NULL, 25
  UNION ALL SELECT 'ACC', 'GA', 'DEPARTMENT', 0, NULL, NULL, 26
  UNION ALL SELECT 'PUR', 'GA', 'DEPARTMENT', 0, NULL, NULL, 27
  UNION ALL SELECT 'HR', 'GA', 'DEPARTMENT', 0, NULL, NULL, 28
  UNION ALL SELECT 'CS', 'GA', 'DEPARTMENT', 0, NULL, NULL, 29
  UNION ALL SELECT 'PP', 'GA', 'DEPARTMENT', 0, NULL, NULL, 30
  UNION ALL SELECT 'IT', 'STI', 'DEPARTMENT', 0, NULL, NULL, 31
  UNION ALL SELECT 'DCC', 'STI', 'DEPARTMENT', 0, 'Management Representative', NULL, 32
  UNION ALL SELECT 'SALES', 'STI', 'DEPARTMENT', 0, NULL, 'Place on the chart to confirm', 33
  UNION ALL SELECT 'INNO', 'STI', 'DEPARTMENT', 0, NULL, 'Place on the chart to confirm', 34
  UNION ALL SELECT 'COST', 'STI', 'DEPARTMENT', 1, 'President', NULL, 35
  UNION ALL SELECT 'SAFETY', 'STI', 'DEPARTMENT', 1, 'Factory Manager', NULL, 36
) x JOIN org_revision r ON r.revision_no = 1 JOIN org_unit u ON u.code = x.code LEFT JOIN org_unit p ON p.code = x.parent;

UPDATE org_unit SET has_register = 1 WHERE code IN (
  'PD', 'INJ-TECH', 'INJ-MAT', 'INJ-CTRL', 'INJ-STAFF', 'NP-SCREEN', 'NP-SPRAY', 'NP-LPRINT', 'NP-LASSY', 'NP-SUISAKU', 'NP-TAPC', 'NP-NMB', 'WH', 'WH-MAT', 'WH-SFG', 'WH-FG', 'WH-PACK', 'EN', 'EN-MAINT', 'EN-MOLD', 'QC', 'ACC', 'PUR', 'HR', 'CS', 'PP', 'IT', 'DCC', 'SALES', 'INNO');

-- Departments are approved by Management, sections and sub-sections by the management group of their department.
INSERT INTO approver_group (name_en, name_th, is_management) VALUES
  ('Management', 'กลุ่มผู้บริหาร', 1),
  ('Production management', 'กลุ่มบริหารการผลิต', 0),
  ('Warehouse management', 'กลุ่มบริหารคลังสินค้า', 0),
  ('Engineering management', 'กลุ่มบริหารวิศวกรรม', 0),
  ('Quality management', 'กลุ่มบริหารคุณภาพ', 0);
UPDATE org_placement p JOIN org_unit u ON u.id = p.unit_id JOIN approver_group g ON g.name_en = CASE
    WHEN p.kind_code = 'DEPARTMENT' THEN 'Management'
    WHEN u.code LIKE 'INJ-%' OR u.code LIKE 'NP-%' THEN 'Production management'
    WHEN u.code LIKE 'WH-%' THEN 'Warehouse management'
    WHEN u.code LIKE 'EN-%' THEN 'Engineering management' END
SET p.approver_group_id = g.id
WHERE u.has_register = 1;

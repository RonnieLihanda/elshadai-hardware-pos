-- ============================================================================
-- SEED DATA — Initial inventory import from Elshadai_s_Hardware_Musembe_1.xlsx
-- Run AFTER 01_schema.sql
-- 67 products, regrouped into 8 categories, each given a new unique SKU.
-- The original Excel item code is preserved in legacy_code for traceability
-- (several original codes were shared by multiple different products).
-- ============================================================================

-- Categories
insert into categories (name) values
  ('Cement & Building Materials'),
  ('Electrical'),
  ('Fixings & Adhesives'),
  ('General Hardware'),
  ('Nails & Fasteners'),
  ('Paints & Painting Supplies'),
  ('Roofing & Metal Works'),
  ('Tools & Hardware Accessories');

-- Products (seeded from initial Excel inventory)
-- old_code kept in legacy_code for traceability; sku is the new unique identifier
insert into products (sku, name, category_id, legacy_code, buying_price, selling_price, quantity_on_hand)
select v.sku, v.name, c.id, v.legacy_code, v.buying_price, v.selling_price, v.qty
from (values
  ('PPS-0001', 'VESTA EMULSION WHITE 4 LTRS', 'Paints & Painting Supplies', '0203002', 460, 700, 9),
  ('PPS-0002', 'VESTA EMULSION CREAM 4 LTS', 'Paints & Painting Supplies', '0203019', 460, 700, 6),
  ('PPS-0003', 'DURA S/FAST WHITE 1 LTRS', 'Paints & Painting Supplies', '0201431', 265, 350, 8),
  ('PPS-0004', 'VESTA GLOSS TRUE BLUE 4 LTS', 'Paints & Painting Supplies', '0203005', 1000, 1350, 2),
  ('PPS-0005', 'VESTA GLOSS CREAM 4 LTS', 'Paints & Painting Supplies', '0203020', 1000, 1350, 2),
  ('PPS-0006', 'BASCO PG DEEP BLUE 1 LTR', 'Paints & Painting Supplies', '0201079', 300, 420, 1),
  ('PPS-0007', 'BASCO PG RUBY RED 1 LTR', 'Paints & Painting Supplies', '0201108', 300, 420, 2),
  ('PPS-0008', 'BASCO PG CREAM 1 LTR', 'Paints & Painting Supplies', '0201009', 300, 420, 3),
  ('PPS-0009', 'BASCO PG BERM/BLUE 1 LTR', 'Paints & Painting Supplies', '0201080', 300, 420, 1),
  ('PPS-0010', 'BASCO PG CREAM 1/2 LTR', 'Paints & Painting Supplies', '0201212', 175, 295, 5),
  ('PPS-0011', 'BASCO W.A LIGHT OAK 1/2 LTR', 'Paints & Painting Supplies', '0206574', 95, 180, 10),
  ('FA-0001', 'CROWN WALLPLAST PUTTY 2.5KG', 'Fixings & Adhesives', '0206574', 175, 295, 10),
  ('FA-0002', 'CROWN WALLPLAST PUTTY 1KG', 'Fixings & Adhesives', '0206576', 80, 170, 10),
  ('FA-0003', 'SAND.EMERY ROLL PUTTY X 25MTS (15cm)', 'Fixings & Adhesives', '0606033', 10, 50, 25),
  ('PPS-0012', 'TURPENTINE 500ML NAS', 'Paints & Painting Supplies', '0208019', 150, 250, 10),
  ('PPS-0013', 'TURPENTINE 1LTR', 'Paints & Painting Supplies', '0208020', 260, 400, 10),
  ('CBM-0001', 'MOMBASA CEMENT SILVER', 'Cement & Building Materials', '1202009', 800, 950, 20),
  ('RMW-0001', 'GCI KIROKO 2.0M X 1.2M', 'Roofing & Metal Works', '0908078', 720, 850, 10),
  ('RMW-0002', 'GCI KIROKO 2.5M X 30G', 'Roofing & Metal Works', '0908079', 900, 1100, 10),
  ('NF-0001', 'NAILS 2" KGS', 'Nails & Fasteners', '0911011', 160, 250, 10),
  ('NF-0002', 'NAILS 11/2" KILOS LOCAL', 'Nails & Fasteners', '0913998', 160, 250, 10),
  ('NF-0003', 'NAILS 2 1/2" KGS', 'Nails & Fasteners', '0911015', 160, 250, 15),
  ('NF-0004', 'NAILS 3" KGS', 'Nails & Fasteners', '0914020', 160, 250, 15),
  ('NF-0005', 'NAILS 4" KGS', 'Nails & Fasteners', '0914025', 160, 250, 15),
  ('NF-0006', 'NAILS 5" KGS', 'Nails & Fasteners', '0914030', 160, 250, 10),
  ('NF-0007', 'NAILS 6" KGS', 'Nails & Fasteners', '0914036', 160, 250, 10),
  ('NF-0008', 'NAILS ROOFING KGS', 'Nails & Fasteners', '0914041', 220, 300, 20),
  ('RMW-0003', 'CHICKEN WIRE 1"X3''GIHINA', 'Roofing & Metal Works', '0980139', 560, 900, 3),
  ('RMW-0004', 'WELDMESH 8X4X8X2GXMM 75X75 4', 'Roofing & Metal Works', '0916001', 520, 850, 5),
  ('FA-0004', 'PONAL PRO. 1/4KG', 'Fixings & Adhesives', '0216023', 170, 280, 10),
  ('FA-0005', 'PONAL PRO. 1/2KG', 'Fixings & Adhesives', '0216022', 300, 420, 10),
  ('CBM-0002', 'WATERPROOF CEMENT KINKY 1KG', 'Cement & Building Materials', '1202028', 55, 175, 25),
  ('FA-0006', 'Gypsum Screws 2.5inch', 'Fixings & Adhesives', 'TET-001', 250, 550, 5),
  ('FA-0007', 'Gypsum Screws 1 inch', 'Fixings & Adhesives', 'TET-002', 100, 250, 5),
  ('E-0001', 'Cable 1.5 ile', 'Electrical', 'TET-003', 3000, 5000, 1),
  ('PPS-0014', 'Paint brush 2inch white', 'Paints & Painting Supplies', 'TET-004', 60, 150, 2),
  ('PPS-0015', 'Paint brush 3inch white', 'Paints & Painting Supplies', 'TET-004', 80, 170, 5),
  ('PPS-0016', 'Paint brush 4inch white', 'Paints & Painting Supplies', 'TET-004', 100, 230, 5),
  ('PPS-0017', 'Paint brush 6 inch white', 'Paints & Painting Supplies', 'TET-004', 150, 300, 3),
  ('PPS-0018', 'Paint brush 2inch black', 'Paints & Painting Supplies', 'TET-004', 100, 170, 5),
  ('PPS-0019', 'Paint brush 3inch black', 'Paints & Painting Supplies', 'TET-004', 130, 200, 5),
  ('PPS-0020', 'Paint brush 4inch black', 'Paints & Painting Supplies', 'TET-004', 180, 250, 5),
  ('PPS-0021', 'Paint brush 5inch black', 'Paints & Painting Supplies', 'TET-004', 200, 300, 3),
  ('PPS-0022', 'Paint brush 6inch black', 'Paints & Painting Supplies', 'TET-004', 230, 350, 3),
  ('THA-0001', 'insulating tape', 'Tools & Hardware Accessories', 'TET-005', 13, 50, 26),
  ('THA-0002', 'thread sill', 'Tools & Hardware Accessories', 'TET-006', 18, 50, 20),
  ('E-0002', 'Cables clips', 'Electrical', 'TET-007', 70, 120, 10),
  ('E-0003', '5 watt LED bulbs - colia', 'Electrical', 'TET-008', 50, 100, 10),
  ('E-0004', '5 watts led - Ktek', 'Electrical', 'TET-009', 60, 150, 10),
  ('E-0005', '7 watt LED bulbs - colia', 'Electrical', 'TET-008', 60, 150, 10),
  ('E-0006', '7 watt LED bulbs - k-tek', 'Electrical', 'TET-008', 70, 150, 10),
  ('E-0007', '9 watt LED bulbs - k-tek', 'Electrical', 'TET-008', 90, 180, 10),
  ('E-0008', '9 watt LED bulbs - colia', 'Electrical', 'TET-008', 80, 170, 10),
  ('E-0009', '12 watt LED bulbs - colia', 'Electrical', 'TET-008', 80, 170, 10),
  ('E-0010', '12 watt LED bulbs - k-tek', 'Electrical', 'TET-008', 90, 180, 10),
  ('E-0011', '15 watt LED bulbs - k-tek', 'Electrical', 'TET-008', 100, 200, 10),
  ('E-0012', '15 watt LED bulbs -colia', 'Electrical', 'TET-008', 100, 200, 10),
  ('THA-0003', 'Spirit small', 'Tools & Hardware Accessories', 'TET-015', 50, 120, 12),
  ('THA-0004', 'cellotape', 'Tools & Hardware Accessories', 'TET-016', 10, 30, 16),
  ('GH-0001', 'Light Masking Tap', 'General Hardware', 'TET-017', 30, 50, 16),
  ('RMW-0005', 'welding rod', 'Roofing & Metal Works', 'TET-018', 17, 40, 60),
  ('THA-0005', 'HG Burner', 'Tools & Hardware Accessories', 'TET-019', 250, 380, 6),
  ('THA-0006', 'Manila 18 ply', 'Tools & Hardware Accessories', 'TET-020', 40, 80, 12),
  ('THA-0007', 'Manila kamba', 'Tools & Hardware Accessories', 'TET-021', 65, 120, 10),
  ('E-0013', 'Twin socket', 'Electrical', 'TET-024', 15, 135, 120),
  ('E-0014', 'Single socket', 'Electrical', 'TET-025', 10, 130, 90),
  ('THA-0008', 'Burner', 'Tools & Hardware Accessories', 'TET-026', 130, 250, 10)
) as v(sku, name, category, legacy_code, buying_price, selling_price, qty)
join categories c on c.name = v.category;

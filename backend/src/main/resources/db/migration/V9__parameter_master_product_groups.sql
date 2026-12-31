CREATE TABLE product_groups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code varchar(80) NOT NULL UNIQUE,
    name varchar(200) NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE products ADD COLUMN product_group_id uuid REFERENCES product_groups(id),
    ADD COLUMN description text;
CREATE INDEX products_group ON products(product_group_id);
INSERT INTO product_groups (code,name) VALUES
    ('BANCASSURANCE','BANCASSURANCE'),
    ('CMS','CMS'),
    ('E_CHANNEL','E-CHANNEL'),
    ('FINANCING','FINANCING'),
    ('FUNDING','FUNDING'),
    ('FUNDING_PRIORITAS','FUNDING PRIORITAS'),
    ('ISLAMIC','ISLAMIC'),
    ('PORSI_HAJI','PORSI HAJI'),
    ('WEALTH','WEALTH')
ON CONFLICT (code) DO UPDATE SET name=excluded.name;

INSERT INTO products (code,name,product_group_id,description) VALUES
    ('010','BaitulMaal',(SELECT id FROM product_groups WHERE code='ISLAMIC'),NULL),
    ('011','Muhammadiyah',(SELECT id FROM product_groups WHERE code='ISLAMIC'),NULL),
    ('B001','Bancass - Avrist - Ahsan',(SELECT id FROM product_groups WHERE code='BANCASSURANCE'),NULL),
    ('B002','Bancass - Avrist - Safa',(SELECT id FROM product_groups WHERE code='BANCASSURANCE'),NULL),
    ('B003','Bancass - Takaful - Hijrah Cendikia',(SELECT id FROM product_groups WHERE code='BANCASSURANCE'),NULL),
    ('B004','Bancass -Sun Life - ASHI',(SELECT id FROM product_groups WHERE code='BANCASSURANCE'),NULL),
    ('B005','Bancass -Sun Life - SHP',(SELECT id FROM product_groups WHERE code='BANCASSURANCE'),NULL),
    ('B006','Bancass-Sun Life - ASHA',(SELECT id FROM product_groups WHERE code='BANCASSURANCE'),NULL),
    ('B007','Bancass-Sun Life-ASHAR',(SELECT id FROM product_groups WHERE code='BANCASSURANCE'),NULL),
    ('B008','Bancass -Sun Life - ASHA PRO',(SELECT id FROM product_groups WHERE code='BANCASSURANCE'),NULL),
    ('B009','Bancass -Sun Life - SAHAJA',(SELECT id FROM product_groups WHERE code='BANCASSURANCE'),NULL),
    ('C001','MADINA',(SELECT id FROM product_groups WHERE code='CMS'),NULL),
    ('C002','Virtual Account (VA)',(SELECT id FROM product_groups WHERE code='CMS'),NULL),
    ('F001','Tabungan Wadiah',(SELECT id FROM product_groups WHERE code='FUNDING'),NULL),
    ('F002','Tabungan Prima Berhadiah (TPB)',(SELECT id FROM product_groups WHERE code='FUNDING'),NULL),
    ('F003','Tabungan RTJH',(SELECT id FROM product_groups WHERE code='FUNDING'),NULL),
    ('F004','Tabungan Payroll',(SELECT id FROM product_groups WHERE code='FUNDING'),NULL),
    ('F005','GIRO',(SELECT id FROM product_groups WHERE code='FUNDING'),NULL),
    ('F006','TD Deposito',(SELECT id FROM product_groups WHERE code='FUNDING'),NULL),
    ('F013','CMS MADINA',(SELECT id FROM product_groups WHERE code='FUNDING'),NULL),
    ('H001','Porsi Haji Regular',(SELECT id FROM product_groups WHERE code='PORSI_HAJI'),NULL),
    ('H002','Porsi Haji Khusus',(SELECT id FROM product_groups WHERE code='PORSI_HAJI'),NULL),
    ('H003','Porsi Umroh',(SELECT id FROM product_groups WHERE code='PORSI_HAJI'),NULL),
    ('L001','KPR',(SELECT id FROM product_groups WHERE code='FINANCING'),NULL),
    ('L002','Multiguna',(SELECT id FROM product_groups WHERE code='FINANCING'),NULL),
    ('L003','Consumer Back to Back',(SELECT id FROM product_groups WHERE code='FINANCING'),NULL),
    ('L004','SME',(SELECT id FROM product_groups WHERE code='FINANCING'),NULL),
    ('L005','ProHajj Reguler',(SELECT id FROM product_groups WHERE code='FINANCING'),NULL),
    ('L006','ProHajj Khusus (ONHplus)',(SELECT id FROM product_groups WHERE code='FINANCING'),NULL),
    ('L007','CICILAN EMAS (SOLEH)',(SELECT id FROM product_groups WHERE code='FINANCING'),NULL),
    ('MP001','Upgrade MP',(SELECT id FROM product_groups WHERE code='FUNDING_PRIORITAS'),NULL),
    ('MP002','NTB Prioritas',(SELECT id FROM product_groups WHERE code='FUNDING_PRIORITAS'),NULL),
    ('MP003','MGM Prioritas',(SELECT id FROM product_groups WHERE code='FUNDING_PRIORITAS'),NULL),
    ('MP004','Below Balance MP',(SELECT id FROM product_groups WHERE code='FUNDING_PRIORITAS'),NULL),
    ('MP005','TD Deposito',(SELECT id FROM product_groups WHERE code='FUNDING_PRIORITAS'),NULL),
    ('MP006','Tabungan Prima Berhadiah (TPB)',(SELECT id FROM product_groups WHERE code='FUNDING_PRIORITAS'),NULL),
    ('W001','Forex Special Rate',(SELECT id FROM product_groups WHERE code='WEALTH'),NULL),
    ('W002','Forex Counter Rate',(SELECT id FROM product_groups WHERE code='WEALTH'),NULL),
    ('W003','SUKUK IPO',(SELECT id FROM product_groups WHERE code='WEALTH'),NULL),
    ('W004','SUKUK Sekunder',(SELECT id FROM product_groups WHERE code='WEALTH'),NULL),
    ('W005','DPLK',(SELECT id FROM product_groups WHERE code='WEALTH'),NULL),
    ('W006','Reksadana',(SELECT id FROM product_groups WHERE code='WEALTH'),NULL),
    ('W007','New MDIN',(SELECT id FROM product_groups WHERE code='E_CHANNEL'),NULL),
    ('W008','QRIS',(SELECT id FROM product_groups WHERE code='E_CHANNEL'),NULL),
    ('W009','EDC',(SELECT id FROM product_groups WHERE code='E_CHANNEL'),NULL)
ON CONFLICT (code) DO UPDATE SET name=excluded.name,product_group_id=excluded.product_group_id,description=excluded.description;

INSERT INTO segments (code,name,description) VALUES
    ('BPR_BPRS_LKS','BPR/BPRS /LKS','Lembaga keuangan'),
    ('PENDIDIKAN','PENDIDIKAN','Perguruan Tinggi, Sekolah,   Pesantren'),
    ('PIHK_TRAVEL','PIHK / TRAVEL','Penyenggara Haji Khusus / Umroh'),
    ('PAYROLL','PAYROLL (PERUSAHAAN)','Perusahaan Non Satker/Lembaga   Negara/BUMN/Pendidikan/Kesehatan'),
    ('KESEHATAN','KESEHATAN','Rumah Sakit, Klinik, Apotik, Farmasi'),
    ('DEVELOPER','DEVELOPER','Developer'),
    ('PROPERTY_AGENT','PROPERTY AGENT','Agen   penjualan properti'),
    ('SATKER','SATKER','Satker BO2 / BPG dibawah   kementerian / pemerintahan'),
    ('LEMBAGA_NEGARA','LEMBAGA NEGARA','Lembaga Negara non Kementerian /   pemerintahan, contoh OJK, MA'),
    ('BUMN','BUMN','BUMN Selected'),
    ('ISLAMIC_ECOSYSTEM','ISLAMIC ECOSYSTEM','Masjid, KBIH, diluar PIHK/Travel'),
    ('LEADS_HO','LEADS HO','Leads Distribusi dari kantor pusat'),
    ('OTHERS','OTHERS','Yang tidak masuk kategori diatas')
ON CONFLICT (code) DO UPDATE SET name=excluded.name,description=excluded.description;

-- Keep referenced legacy products for historical leads and hide them from new selection.
UPDATE products SET is_active=false WHERE code IN (
'TAB_HIJRAH', 'TAB_HIJRAH_HAJI_USD', 'TAB_HAJI_ANAK_HEBAT', 'TAB_HIJRAH_BISNIS', 'TAB_HIJRAH_VALAS', 'TAB_HIJRAH_HAJI', 'TAB_PRIMA_BERHADIAH', 'TAB_JAMAAH_HAJI', 'TABUNGANKU', 'TAB_HIJRAH_RENCANA', 'TAB_HIJRAH_PRIMA', 'TAB_SIMPEL', 'TAB_HIJRAH_PAYROLL', 'DEP_HIJRAH', 'DEP_ONLINE_HIJRAH', 'DEP_HIJRAH_WAKAF', 'CASH_WAKAF_LINKED_DEP', 'GIRO_HIJRAH', 'GIRO_HIJRAH_ULTIMA', 'GIRO_HIJRAH_SAR', 'PROHAJJ_SIGNATURE', 'KPR_HIJRAH', 'SOLUSI_EMAS_HIJRAH', 'PROHAJJ_PLUS', 'MULTIGUNA_HIJRAH', 'TAB_MUDHARABAH_CORP', 'GIRO_HIJRAH_CORP', 'GIRO_HIJRAH_ULTIMA_CORP', 'FIN_MODAL_KERJA', 'FIN_ASSET_REFINANCE', 'FIN_INVESTASI', 'FIN_SINDIKASI', 'FIN_REKENING_KORAN_SYARIAH', 'AR_FINANCING', 'BANK_GARANSI', 'TRADE_EKSPOR', 'TRADE_IMPOR', 'SBLC', 'LETTER_OF_CREDIT', 'SKBDN', 'SUKUK', 'CASH_WAQF_LINKED_SUKUK', 'REKSA_DANA', 'PENSIUN_HIJRAH', 'TAKAFUL_HIJRAH_CENDEKIA', 'SUNLIFE_ARAFAH_USD', 'SUNLIFE_SAHAJA', 'SUN_HEALTHCARE_SYARIAH', 'SUNLIFE_AMANAH_PRO', 'SUNLIFE_PROTEKSI');

UPDATE lead_channels SET name=CASE code WHEN 'KEBUN' THEN 'KEBUN' ELSE 'NON KEBUN' END WHERE code IN ('KEBUN','NON_KEBUN');

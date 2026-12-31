BEGIN;

-- Initial master data only. Existing values and activation choices are preserved.
INSERT INTO status_classes (code, name) VALUES
    ('OPEN', 'Open'),
    ('PENDING', 'Pending'),
    ('CLOSED_WON', 'Closed'),
    ('CLOSED_LOST', 'Closed'),
    ('CLOSED_BY_SYSTEM', 'Closed')
ON CONFLICT (code) DO NOTHING;

INSERT INTO statuses (code, name, status_class_id) VALUES
    ('OPEN', 'Open', (SELECT id FROM status_classes WHERE code = 'OPEN')),
    ('NO_ANSWER', 'Ditelepon tidak diangkat', (SELECT id FROM status_classes WHERE code = 'OPEN')),
    ('PENDING', 'Menunggu tindak lanjut', (SELECT id FROM status_classes WHERE code = 'PENDING')),
    ('CLOSED', 'Ditutup', (SELECT id FROM status_classes WHERE code = 'PENDING'))
ON CONFLICT (code) DO NOTHING;

INSERT INTO lead_types (code, name) VALUES
    ('OWN_LEAD', 'Own Lead'),
    ('CAMPAIGN', 'Campaign')
ON CONFLICT (code) DO NOTHING;

INSERT INTO activity_types (code, name) VALUES
    ('CALL', 'Telepon'),
    ('VISIT', 'Kunjungan')
ON CONFLICT (code) DO NOTHING;

INSERT INTO lead_event_types (code, name) VALUES
    ('LEAD_CREATED', 'Lead dibuat'),
    ('LEAD_DISTRIBUTED', 'Lead didistribusikan'),
    ('LEAD_REASSIGNED', 'Lead dipindahkan'),
    ('LEAD_SYSTEM_CLOSED', 'Lead ditutup oleh sistem')
ON CONFLICT (code) DO NOTHING;

INSERT INTO work_modes (code, name) VALUES
    ('WFH', 'WFH'),
    ('WFO', 'WFO'),
    ('CUTI', 'Cuti')
ON CONFLICT (code) DO NOTHING;

INSERT INTO leave_statuses (code, name) VALUES
    ('PENDING', 'Pending'),
    ('APPROVED', 'Approved')
ON CONFLICT (code) DO NOTHING;

INSERT INTO content_types (code, name) VALUES
    ('NEWS', 'News'),
    ('LEARNING', 'Learning'),
    ('FLYER', 'Flyer')
ON CONFLICT (code) DO NOTHING;

-- Parameter Master UPDATE.xlsx, visible Product Group and Product Detail sheets.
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

UPDATE products SET is_active=false WHERE code IN (
'TAB_HIJRAH', 'TAB_HIJRAH_HAJI_USD', 'TAB_HAJI_ANAK_HEBAT', 'TAB_HIJRAH_BISNIS', 'TAB_HIJRAH_VALAS', 'TAB_HIJRAH_HAJI', 'TAB_PRIMA_BERHADIAH', 'TAB_JAMAAH_HAJI', 'TABUNGANKU', 'TAB_HIJRAH_RENCANA', 'TAB_HIJRAH_PRIMA', 'TAB_SIMPEL', 'TAB_HIJRAH_PAYROLL', 'DEP_HIJRAH', 'DEP_ONLINE_HIJRAH', 'DEP_HIJRAH_WAKAF', 'CASH_WAKAF_LINKED_DEP', 'GIRO_HIJRAH', 'GIRO_HIJRAH_ULTIMA', 'GIRO_HIJRAH_SAR', 'PROHAJJ_SIGNATURE', 'KPR_HIJRAH', 'SOLUSI_EMAS_HIJRAH', 'PROHAJJ_PLUS', 'MULTIGUNA_HIJRAH', 'TAB_MUDHARABAH_CORP', 'GIRO_HIJRAH_CORP', 'GIRO_HIJRAH_ULTIMA_CORP', 'FIN_MODAL_KERJA', 'FIN_ASSET_REFINANCE', 'FIN_INVESTASI', 'FIN_SINDIKASI', 'FIN_REKENING_KORAN_SYARIAH', 'AR_FINANCING', 'BANK_GARANSI', 'TRADE_EKSPOR', 'TRADE_IMPOR', 'SBLC', 'LETTER_OF_CREDIT', 'SKBDN', 'SUKUK', 'CASH_WAQF_LINKED_SUKUK', 'REKSA_DANA', 'PENSIUN_HIJRAH', 'TAKAFUL_HIJRAH_CENDEKIA', 'SUNLIFE_ARAFAH_USD', 'SUNLIFE_SAHAJA', 'SUN_HEALTHCARE_SYARIAH', 'SUNLIFE_AMANAH_PRO', 'SUNLIFE_PROTEKSI');

-- Reference values required by the existing application endpoints.
INSERT INTO leave_statuses (code,name) VALUES
    ('REJECTED','Rejected')
ON CONFLICT (code) DO NOTHING;

INSERT INTO leave_types (code,name) VALUES
    ('ANNUAL_LEAVE','Cuti Tahunan'),
    ('SICK_LEAVE','Izin Sakit'),
    ('FAMILY_PERMIT','Izin Keperluan Keluarga'),
    ('TRAINING_DUTY','Dinas Luar / Training')
ON CONFLICT (code) DO NOTHING;

INSERT INTO customer_categories (code,name) VALUES
    ('INDIVIDU','Individu'),
    ('NON_INDIVIDU','Non Individu'),
    ('MUAMALAT_PRIORITAS','Muamalat Prioritas')
ON CONFLICT (code) DO NOTHING;

-- Segment Group names and descriptions from Parameter Master UPDATE.xlsx.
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

INSERT INTO activity_types (code,name) VALUES
    ('JOINT_VISIT','Joint Visit'),
    ('FOLLOW_UP_TELE','Follow Up TELE'),
    ('FOLLOW_UP_FLOW_RATE','Follow Up Flow Rate'),
    ('SERVICE_CALL','Service Call'),
    ('EVENT','Event'),
    ('TRAINING','Training'),
    ('PROSES_PKS','Proses PKS'),
    ('SERVICE_WALK_IN','Service Walk in Customer'),
    ('ENGAGEMENT_DEVELOPER','Engagement Developer'),
    ('RENCANA','Rencana'),
    ('AKAD_PEMBIAYAAN','Akad Pembiayaan'),
    ('DOCUMENT_PICK_UP','Document Pick Up'),
    ('MAKING_PROPOSAL','Making Proposal')
ON CONFLICT (code) DO NOTHING;

INSERT INTO statuses (code,name,status_class_id) VALUES
    ('NASABAH_SIBUK','Nasabah Sibuk',(SELECT id FROM status_classes WHERE code='OPEN')),
    ('RENCANA','RENCANA',(SELECT id FROM status_classes WHERE code='OPEN')),
    ('TELEPON_SIBUK','Telepon Sibuk',(SELECT id FROM status_classes WHERE code='OPEN')),
    ('TELEPON_TIDAK_DIANGKAT','Telepon tidak diangkat',(SELECT id FROM status_classes WHERE code='OPEN')),
    ('AKAD_PEMBIAYAAN','Akad Pembiayaan',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('BUAT_JANJI_VISIT','Buat Janji Visit',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('KBIH_CEK_PKS','KBIH/PIHK-Cek PKS Program aktif',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('KBIH_SURAT_PENAWARAN','KBIH/PIHK-Kirim Surat Penawaran Prog. Taktikal',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('KEBUTUHAN_TERIDENTIFIKASI','Kebutuhan nasabah teridentifikasi',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('HUBUNGI_LAGI_NANTI','Minta dihubungi lagi nanti',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('NASABAH_HARUS_VISIT','Nasabah Harus di Visit',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('PIKIR_PIKIR_DULU','Pikir-pikir dulu',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('DISKUSI_INTERNAL','Proses Diskusi Internal',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('PROSES_PEMBIAYAAN','Proses Pembiayaan',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('TANYA_KELUARGA','Tanya keluarga dulu',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('AKAD_PKS','Akad PKS',(SELECT id FROM status_classes WHERE code='CLOSED_WON')),
    ('BOOKING_PEMBIAYAAN','Booking Pembiayaan',(SELECT id FROM status_classes WHERE code='CLOSED_WON')),
    ('CLOSING_PRODUK','Closing Produk',(SELECT id FROM status_classes WHERE code='CLOSED_WON')),
    ('CLOSING_REFERAL','Closing Referal Product',(SELECT id FROM status_classes WHERE code='CLOSED_WON')),
    ('CLOSING_MENUNGGU_APPROVAL','Closing tp menunggu approval',(SELECT id FROM status_classes WHERE code='CLOSED_WON')),
    ('CIF_UNCLEAN_SELESAI','Follow Up CIF Unclean Selesai',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('KBIH_SUBMIT_FORM','KBIH/PIHK-Submit Form Keikutsertaan Prog.Taktikal',(SELECT id FROM status_classes WHERE code='CLOSED_WON')),
    ('SUDAH_PUNYA_PRODUK','Nasabah sudah punya produk',(SELECT id FROM status_classes WHERE code='CLOSED_LOST')),
    ('TIDAK_ELIGIBLE','Nasabah tidak eligible leads',(SELECT id FROM status_classes WHERE code='CLOSED_LOST')),
    ('TIDAK_TERTARIK','Nasabah tidak Tertarik',(SELECT id FROM status_classes WHERE code='CLOSED_LOST')),
    ('NOMOR_INVALID','Nomor Invalid/tulalit',(SELECT id FROM status_classes WHERE code='CLOSED_LOST')),
    ('OUT_OF_COVERAGE','Out Of Coverage Area',(SELECT id FROM status_classes WHERE code='CLOSED_LOST')),
    ('PENDAFTARAN_PKS_BERHASIL','Pendaftaran PKS berhasil',(SELECT id FROM status_classes WHERE code='CLOSED_WON')),
    ('PRESENTASI_PRODUK','Presentasi Produk',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('SALES_CLINIC_CABANG','Sales Clinic Cabang',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('SERVICE_GREETINGS_CALL','Service Call/ Greetings Call',(SELECT id FROM status_classes WHERE code='PENDING')),
    ('TELEPON_SALAH_SAMBUNG','Telepon Salah Sambung',(SELECT id FROM status_classes WHERE code='CLOSED_LOST')),
    ('TIDAK_BISA_DIHUBUNGI_CLOSING','Tidak bisa dihubungi saat closing',(SELECT id FROM status_classes WHERE code='CLOSED_LOST')),
    ('TIDAK_TERTARIK_PRODUK_LAIN','Tidak tertarik - Ingin Produk lain saja',(SELECT id FROM status_classes WHERE code='CLOSED_LOST')),
    ('TIDAK_TERTARIK_PLAFON_KECIL','Tidak tertarik - Plafon Kecil',(SELECT id FROM status_classes WHERE code='CLOSED_LOST')),
    ('TIDAK_TERTARIK_SUDAH_PORSI','Tidak tertarik - Sudah Porsi',(SELECT id FROM status_classes WHERE code='CLOSED_LOST')),
    ('TIDAK_TERTARIK_TENOR_PENDEK','Tidak tertarik - Tenor Pendek',(SELECT id FROM status_classes WHERE code='CLOSED_LOST')),
    ('CLOSED_BY_SYSTEM','Closed By System',(SELECT id FROM status_classes WHERE code='CLOSED_BY_SYSTEM'))
ON CONFLICT (code) DO NOTHING;

-- Sync V4 domain metadata columns so fresh DB and Testcontainers match migrated databases
-- without modifying existing master names or is_active flags.
UPDATE statuses
SET is_selectable_result = CASE
    WHEN UPPER(code) IN ('OPEN', 'PENDING', 'CLOSED', 'CLOSED_BY_SYSTEM') THEN FALSE
    ELSE TRUE
END;

UPDATE activity_types
SET kpi_channel = CASE
        WHEN UPPER(code) IN ('CALL', 'DEMO-CALL', 'SERVICE_CALL', 'FOLLOW_UP_TELE', 'FOLLOW_UP_FLOW_RATE')
             OR (code || ' ' || name) ~* '(call|telepon|telpon|tele|phone|whatsapp)'
            THEN 'CALL'
        WHEN UPPER(code) IN (
                'VISIT', 'DEMO-VISIT', 'JOINT_VISIT', 'EVENT', 'TRAINING',
                'PROSES_PKS', 'SERVICE_WALK_IN', 'ENGAGEMENT_DEVELOPER',
                'AKAD_PEMBIAYAAN', 'DOCUMENT_PICK_UP'
             )
             OR (code || ' ' || name) ~* '(visit|kunjungan|tatap.?muka|face.?to.?face|event|training|akad|walk.?in|pks|developer|pick.?up|pickup)'
            THEN 'VISIT'
        ELSE 'OTHER'
    END;

UPDATE activity_types
SET requires_geotag = (kpi_channel = 'VISIT');

UPDATE customer_categories
SET is_priority = (UPPER(code) LIKE '%PRIORIT%' OR UPPER(name) LIKE '%PRIORIT%');

UPDATE roles
SET is_branch_manager = (
    UPPER(code) LIKE '%SUPERVISOR%'
    OR UPPER(code) LIKE '%SPV%'
    OR UPPER(code) LIKE '%HEAD%'
    OR UPPER(code) LIKE '%BM%'
    OR UPPER(name) LIKE '%KEPALA CABANG%'
    OR UPPER(name) LIKE '%BRANCH MANAGER%'
    OR UPPER(name) LIKE '%SUPERVISOR%'
);

INSERT INTO targets (metric_key, name, unit, target_value, is_master) VALUES
    ('call', 'Call / hari', 'per_day', 10, true),
    ('visit', 'Visit / hari', 'per_day', 2, true),
    ('followUpRate', 'Follow-up Rate', 'percent', NULL, true),
    ('successRate', 'Success Rate', 'percent', NULL, true),
    ('closing', 'Closing', 'idr_month', NULL, true),
    ('leads', 'Leads', 'count', NULL, true)
ON CONFLICT (metric_key) WHERE is_master DO NOTHING;

INSERT INTO user_targets (user_id, target_id)
SELECT u.id, t.id FROM users u CROSS JOIN targets t
WHERE u.is_active AND fn_user_ui_role(u.id) = 'RM'
  AND t.is_master AND t.metric_key IN ('call','visit') AND t.is_active
  AND NOT EXISTS (
    SELECT 1 FROM user_targets ut JOIN targets assigned ON assigned.id=ut.target_id
    WHERE ut.user_id=u.id AND assigned.metric_key=t.metric_key
  )
ON CONFLICT DO NOTHING;

INSERT INTO lead_channels(id,code,name) VALUES
 ('baf00000-0000-4000-8000-000000000001','KEBUN','KEBUN'),
 ('baf00000-0000-4000-8000-000000000002','NON_KEBUN','NON KEBUN')
ON CONFLICT(code) DO UPDATE SET name=excluded.name;
INSERT INTO source_lead(code,name) VALUES ('own_lead','Own Lead'),('campaign','Campaign'),('refer_lead','Refer Lead') ON CONFLICT(code) DO NOTHING;

COMMIT;

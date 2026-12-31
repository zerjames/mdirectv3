ALTER TABLE customers ADD COLUMN avatar_object_key text;
ALTER TABLE customers ADD CONSTRAINT customer_avatar_key_valid
 CHECK (avatar_object_key IS NULL OR valid_object_keys(ARRAY[avatar_object_key]));

CREATE TABLE holiday_calendar_years (
 year integer PRIMARY KEY CHECK(year BETWEEN 1900 AND 9999),
 source_url text NOT NULL,
 verified_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE calendar_holidays (
 holiday_date date NOT NULL,
 kind text NOT NULL CHECK(kind IN ('NATIONAL_HOLIDAY','COLLECTIVE_LEAVE')),
 name text NOT NULL,
 source_url text NOT NULL,
 PRIMARY KEY(holiday_date,kind)
);

-- Official SKB dates; 2025 includes the August 2025 revision. No runtime network dependency.
INSERT INTO calendar_holidays VALUES ('2025-01-01','NATIONAL_HOLIDAY','Tahun Baru Masehi','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-01-27','NATIONAL_HOLIDAY','Isra Mikraj','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-01-29','NATIONAL_HOLIDAY','Tahun Baru Imlek','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-03-29','NATIONAL_HOLIDAY','Hari Suci Nyepi','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-03-31','NATIONAL_HOLIDAY','Idulfitri','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-04-01','NATIONAL_HOLIDAY','Idulfitri','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-04-18','NATIONAL_HOLIDAY','Wafat Yesus Kristus','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-04-20','NATIONAL_HOLIDAY','Paskah','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-05-01','NATIONAL_HOLIDAY','Hari Buruh','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-05-12','NATIONAL_HOLIDAY','Waisak','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-05-29','NATIONAL_HOLIDAY','Kenaikan Yesus Kristus','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-06-01','NATIONAL_HOLIDAY','Hari Lahir Pancasila','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-06-06','NATIONAL_HOLIDAY','Iduladha','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-06-27','NATIONAL_HOLIDAY','Tahun Baru Islam','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-08-17','NATIONAL_HOLIDAY','Hari Kemerdekaan','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-09-05','NATIONAL_HOLIDAY','Maulid Nabi Muhammad','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-12-25','NATIONAL_HOLIDAY','Natal','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-01-28','COLLECTIVE_LEAVE','Imlek','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-03-28','COLLECTIVE_LEAVE','Nyepi','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-04-02','COLLECTIVE_LEAVE','Idulfitri','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-04-03','COLLECTIVE_LEAVE','Idulfitri','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-04-04','COLLECTIVE_LEAVE','Idulfitri','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-04-07','COLLECTIVE_LEAVE','Idulfitri','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-05-13','COLLECTIVE_LEAVE','Waisak','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-05-30','COLLECTIVE_LEAVE','Kenaikan Yesus Kristus','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-06-09','COLLECTIVE_LEAVE','Iduladha','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-08-18','COLLECTIVE_LEAVE','Hari Kemerdekaan','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2025-12-26','COLLECTIVE_LEAVE','Natal','https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO holiday_calendar_years(year,source_url) VALUES (2025,'https://www2.kemenkopmk.go.id/sites/default/files/artikel/2025-08/SKB%20Perubahan%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202025.pdf');
INSERT INTO calendar_holidays VALUES ('2026-01-01','NATIONAL_HOLIDAY','Tahun Baru Masehi','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-01-16','NATIONAL_HOLIDAY','Isra Mikraj','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-02-17','NATIONAL_HOLIDAY','Tahun Baru Imlek','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-03-19','NATIONAL_HOLIDAY','Hari Suci Nyepi','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-03-21','NATIONAL_HOLIDAY','Idulfitri','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-03-22','NATIONAL_HOLIDAY','Idulfitri','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-04-03','NATIONAL_HOLIDAY','Wafat Yesus Kristus','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-04-05','NATIONAL_HOLIDAY','Paskah','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-05-01','NATIONAL_HOLIDAY','Hari Buruh','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-05-14','NATIONAL_HOLIDAY','Kenaikan Yesus Kristus','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-05-27','NATIONAL_HOLIDAY','Iduladha','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-05-31','NATIONAL_HOLIDAY','Waisak','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-06-01','NATIONAL_HOLIDAY','Hari Lahir Pancasila','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-06-16','NATIONAL_HOLIDAY','Tahun Baru Islam','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-08-17','NATIONAL_HOLIDAY','Hari Kemerdekaan','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-08-25','NATIONAL_HOLIDAY','Maulid Nabi Muhammad','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-12-25','NATIONAL_HOLIDAY','Natal','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-02-16','COLLECTIVE_LEAVE','Imlek','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-03-18','COLLECTIVE_LEAVE','Nyepi','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-03-20','COLLECTIVE_LEAVE','Idulfitri','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-03-23','COLLECTIVE_LEAVE','Idulfitri','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-03-24','COLLECTIVE_LEAVE','Idulfitri','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-05-15','COLLECTIVE_LEAVE','Kenaikan Yesus Kristus','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-05-28','COLLECTIVE_LEAVE','Iduladha','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2026-12-24','COLLECTIVE_LEAVE','Natal','https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO holiday_calendar_years(year,source_url) VALUES (2026,'https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026');
INSERT INTO calendar_holidays VALUES ('2027-01-01','NATIONAL_HOLIDAY','Tahun Baru Masehi','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-01-05','NATIONAL_HOLIDAY','Isra Mikraj','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-02-06','NATIONAL_HOLIDAY','Tahun Baru Imlek','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-03-08','NATIONAL_HOLIDAY','Hari Suci Nyepi','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-03-10','NATIONAL_HOLIDAY','Idulfitri','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-03-11','NATIONAL_HOLIDAY','Idulfitri','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-03-26','NATIONAL_HOLIDAY','Wafat Yesus Kristus','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-03-28','NATIONAL_HOLIDAY','Paskah','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-05-01','NATIONAL_HOLIDAY','Hari Buruh','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-05-06','NATIONAL_HOLIDAY','Kenaikan Yesus Kristus','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-05-17','NATIONAL_HOLIDAY','Iduladha','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-05-20','NATIONAL_HOLIDAY','Waisak','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-06-01','NATIONAL_HOLIDAY','Hari Lahir Pancasila','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-06-06','NATIONAL_HOLIDAY','Tahun Baru Islam','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-08-15','NATIONAL_HOLIDAY','Maulid Nabi Muhammad','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-08-17','NATIONAL_HOLIDAY','Hari Kemerdekaan','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-12-25','NATIONAL_HOLIDAY','Natal','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-12-26','NATIONAL_HOLIDAY','Isra Mikraj','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-02-05','COLLECTIVE_LEAVE','Imlek','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-03-09','COLLECTIVE_LEAVE','Idulfitri','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-03-12','COLLECTIVE_LEAVE','Idulfitri','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-03-15','COLLECTIVE_LEAVE','Idulfitri','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-03-25','COLLECTIVE_LEAVE','Wafat Yesus Kristus','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-05-18','COLLECTIVE_LEAVE','Iduladha','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-05-19','COLLECTIVE_LEAVE','Waisak','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO calendar_holidays VALUES ('2027-12-24','COLLECTIVE_LEAVE','Natal','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');
INSERT INTO holiday_calendar_years(year,source_url) VALUES (2027,'https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027');

/**
 * Parser for Hizkia Setiadi / Leader TA Excel master list
 */

export interface ParsedHizkiaItem {
  sku: string;
  productName: string;
  productType: string; // Dry, Fresh, Frozen, etc.
  frequency: string;   // Weekly, Quarterly, etc.
  sloc: string;
  stockAvail: number;
}

export const RAW_HIZKIA_EXCEL_TEXT = `SKU Number	Product Name	Product Type	Frequency	SLOC Rak	AIF	SO TODAY	STOCK AVAIL
8999777017675	Hansaplast Plester Bekas Luka 1 Pack	Dry	Weekly	L2-AMD-D4-T6-3	aman	AMAN	4
8997016511588	Interlac Probiotik Drops/Menjaga Kesehatan Saluran Pencernaan Suplemen Pencernaan, Serat & Probiotik 5 ml	Dry	Weekly	L2-AMD-D4-T6-7	aman	AMAN	2
FL-BZT-CM-900	FITlife Beazt Whey Protein Concentrate (Wpro Upgraded) Choco Malt 2lbs 900 gram	Dry	Weekly	L2-AMD-E10-T1-8	aman	AMAN	2
FL-TRI-SC-900	FITlife Truiso Whey Protein Isolate (WPro Iso Upgraded) Salted Caramel 2lbs 900 gram	Dry	Weekly	L2-AMD-E9-T6-2	aman	AMAN	2
FL-TRI-CM-900	FITlife Truiso Whey Protein Isolate (WPro Iso Upgraded) Choco Malt 2lbs 900 gram	Dry	Weekly	L2-AMD-E9-T6-3	aman	AMAN	2
769503608723	Balans Meal Shake UYU Series Granoberry Latte Suplemen Diet & Pengelolaan Berat Badan 12 Sachet	Dry	Weekly	L2-AMD-F15-T3-8	aman	AMAN	2
8992946122002	Tropical Minyak Goreng Botol 2 Liter	Dry	Weekly	L2-AMD-F2-T1-2	aman	AMAN	35
8992826111089	Filma Minyak Goreng Pouch 2 Liter	Dry	Weekly	L2-AMD-H1-T6-2	aman	AMAN	18
769503608730	Balans Meal Shake Choco Oat Suplemen Diet & Pengelolaan Berat Badan 12 Sachet	Dry	Weekly	L2-AMD-H12-T1-5	aman	AMAN	2
749921004024	Tropicana Slim Cafe Latte Sugar Free 3in1 Kopi Bubuk Box 10 sachets x 14 gram 140 gram	Dry	Weekly	L2-AMD-H12-T3-3	aman	AMAN	2
10000000004268	Kremes Kraton Pedas Daun Jeruk 260 gram	Dry	Weekly	L2-AMD-H2-T4-1	aman	AMAN	2
8990007660173	Prabu Makaroni Panggang 200gram 200 gram	Dry	Weekly	L2-AMD-H3-T4-1	aman	AMAN	6
8992802003032	Morinaga Chil Kid Gold Vanilla 1-3 Tahun Susu Formula 1560 gram	Dry	Weekly	L2-AMD-H8-T1-4	aman	AMAN	2
8997240490215	Francis Organic Classic Pancake Mix Original 200 gram	Dry	Weekly	L2-AMD-J12-T1-1	aman	AMAN	4
8710917003033	Wijsman Butter 1 kg	Dry	Weekly	L2-AMD-J14-T6-5	aman	AMAN	2
089686041705	Indomie Goreng Special Jumbo Mie Instan 129 gram	Dry	Weekly	L2-AMD-K4-T1-1	aman	AMAN	155
089686010046	Indomie Kuah Ayam Spesial Mie Instan 68 gram	Dry	Weekly	L2-AMD-K4-T3-2	aman	AMAN	127
089686910704	Indomie Goreng Rendang Mie Instan 91 gram	Dry	Weekly	L2-AMD-K4-T5-4	aman	AMAN	39
8997239630332	Plossa Blister Press & Soothe Citrus Minyak Angin 10 ml	Dry	Quarterly	L2-AMD-D2-T1-1	aman	AMAN	3
8992843120507	Betadine Ointment Salep Luka Antiseptik 5 gram	Dry	Quarterly	L2-AMD-D2-T1-2	aman	AMAN	3
749921040565	WRP Active Fibby Fiber Drink 105 gram	Dry	Quarterly	L2-AMD-D2-T1-3	aman	AMAN	2
8992821100026	Rohto Obat Tetes Mata Iritasi Ringan 7 ml	Dry	Quarterly	L2-AMD-D2-T1-4	aman	AMAN	4
002031101060	Renu Fresh Multi Purpose Solution Cairan Softlens 60 ml	Dry	Quarterly		aman	AMAN	0
310119032824	Renu Fresh Multi Purpose Solution Cairan Softlens 355 ml	Dry	Quarterly	L2-AMD-D2-T1-6	aman	AMAN	5
383113	Pink Rabbit Chupie Brown Normal Softlens 1 Pair	Dry	Quarterly	L2-AMD-D2-T1-7	aman	AMAN	2
121504	Pink Rabbit Aera Brown Normal Softlens 1 Pair	Dry	Quarterly	L2-AMD-D2-T1-8	aman	AMAN	2
8994461020009	Minosep Red Antiseptic Mouthwash 60 ml	Dry	Quarterly	L2-AMD-D2-T1-9	aman	AMAN	4
8994591070011	Redoxon Vitamin C & Zinc Jeruk Effervscent 10 Tablet	Dry	Quarterly	L2-AMD-D2-T2-1	aman	AMAN	3
2100000384938	Ciak Po Chicken Herbal Soup 1 Pack	Dry	Quarterly	L2-AMD-D2-T2-10	aman	AMAN	3
8993113021074	Peditox Obat Kutu Rambut 50 ml	Dry	Quarterly	L2-AMD-D2-T2-2	aman	AMAN	4
8998777145043	Imboost Force FCT Suplemen Daya Tahan Tubuh 20 Kaplet	Dry	Quarterly	L2-AMD-D2-T2-3	aman	AMAN	3
8994388145939	Rhinos Neo Drops Obat Flu 10 ml	Dry	Quarterly	L2-AMD-D2-T2-4	aman	AMAN	2
781243	Sanmol Sirup Paracetamol Anak dan Dewasa 60 ml	Dry	Quarterly	L2-AMD-D2-T2-5	aman	AMAN	10
8993347005086	Polysilane Sirup Obat Maag dan Kembung 180 ml	Dry	Quarterly	L2-AMD-D2-T2-6	aman	AMAN	5
8993347003259	Proris Ibuprofen Suspensi Jeruk Obat Demam 60 ml	Dry	Quarterly	L2-AMD-D2-T2-7	aman	AMAN	4
8993478101053	Actifed Plus Cough Suppressant Obat Batuk Kering dan Pilek 60 ml	Dry	Quarterly	L2-AMD-D2-T2-8	aman	AMAN	5
8993478101039	Actifed Sirup Obat Pilek dan Alergi Pernapasan 60 ml	Dry	Quarterly	L2-AMD-D2-T2-9	aman	AMAN	4
8901138501655	Himalaya Ashvagandha Suplemen Suplemen Otak & Fungsi Kognitif 60 Kapsul	Dry	Quarterly	L2-AMD-D2-T3-1	aman	AMAN	2
8992821100118	Rohto Cool Obat Tetes Mata Merah 7 ml	Dry	Quarterly	L2-AMD-D2-T3-10	aman	AMAN	4
8993515100537	CTM 4 Mg Obat Alergi Rhinitis Gatal Gatal dan Biduran 12 Tablet 50 ml	Dry	Quarterly	L2-AMD-D2-T3-2	aman	AMAN	4
8997239630110	Adem Sari Sparkling Lime Box 7gram x 12pcs 1 Box	Dry	Quarterly	L2-AMD-D2-T3-3	aman	AMAN	4
8994448513906	Ricu's Secret BYFT Rasa Delima Suplemen Diet & Pengelolaan Berat Badan 15 gram	Dry	Quarterly		aman	AMAN	0
8996200900092	Herocyn Bedak Obat Untuk Kulit 85 gram	Dry	Quarterly	L2-AMD-D2-T3-5	aman	AMAN	4
8994591400214	Incidal-OD 10mg Obat Pilek Alergi dan Biduran 4 Kapsul	Dry	Quarterly	L2-AMD-D2-T3-6	aman	AMAN	4
8994448513302	Ricu's Secret BYFT Rasa Lemon Suplemen Diet & Pengelolaan Berat Badan 15 gram	Dry	Quarterly		aman	AMAN	0
8885015220085	Insto Regular 15ml 1 pcs	Dry	Quarterly	L2-AMD-D2-T3-9	aman	AMAN	2
6281073210198	Paket Al Shifa Natural Honey 500 + 125 gram 1 Pack	Dry	Quarterly	L2-AMD-D2-T4-1	aman	AMAN	1
8994472000069	Cap Kapak Minyak Angin 56 ml	Dry	Quarterly	L2-AMD-D2-T4-10	aman	AMAN	2
8992003783412	Antangin Mint Obat Herbal Masuk Angin 1 Box	Dry	Quarterly	L2-AMD-D2-T4-2	aman	AMAN	2
8998898101447	Tolak Angin Obat Herbal Masuk Angin 12 sachets 1 Box	Dry	Quarterly	L2-AMD-D2-T4-3	aman	AMAN	13
8935757259208	Nutrimax Vitamin D3 800 IU + K2 Menaquin Gold 30 Tablet	Dry	Quarterly	L2-AMD-D2-T4-4	aman	AMAN	2
8996838101014	OBH Nellco Special PE Menthol Sirup Obat Flu dan Batuk 100 ml	Dry	Quarterly	L2-AMD-D2-T4-5	aman	AMAN	3
8935757258409	Nutrimax Vitamin D3 400IU 120 Tablet	Dry	Quarterly	L2-AMD-D2-T4-6	aman	AMAN	3
8998898280449	Tolak Angin Flu Obat Flu Batuk Demam Pusing 12 sachets 1 Box	Dry	Quarterly	L2-AMD-D2-T4-7	aman	AMAN	3
8993058304812	Bejo Herbal Jahe Merah Obat Masuk Angin 12 Sachets	Dry	Quarterly	L2-AMD-D2-T4-9	aman	AMAN	2
4710614726253	Easy Touch Blood Glucose Test Strip 25 Strip	Dry	Quarterly	L2-AMD-D2-T5-1	aman	AMAN	1
4710614722132	EasyTouch Blood Cholesterol Test Strips 10 Strip	Dry	Quarterly	L2-AMD-D2-T5-2	aman	AMAN	2
4710614722026	EasyTouch Blood Urid Acid Test Strip 25 Strip	Dry	Quarterly	L2-AMD-D2-T5-3	aman	AMAN	2
4710612033254	Autocheck Total Cholesterol Test Strip 10 Strip	Dry	Quarterly	L2-AMD-D2-T5-4	aman	AMAN	2
4015630018284	Accu-Chek Softclix Jarum Lancet 100 pcs	Dry	Quarterly	L2-AMD-D2-T5-7	aman	AMAN	3
4975479498015	Omron MC-246 Thermometer Digital 1 pcs	Dry	Quarterly	L2-AMD-D2-T5-8	aman	AMAN	7
6946572600818	Conbowel Obat Diare Tablet Pencernaan & Lambung 12 Tablet	Dry	Quarterly	L2-AMD-D2-T5-9	aman	AMAN	2
8992003000151	Herbana Little Lila Immunesupport Suplemen Anak Suplemen Anak 12 Sticks	Dry	Quarterly	L2-AMD-D2-T6-1	aman	AMAN	2
9556108212025	Strepsils Soothing Honey Lemon Permen Pelega Tenggorokan 12 Butir	Dry	Quarterly	L2-AMD-D2-T6-10	aman	AMAN	3
8992772403061	Vegeta Herbal Anggur Merah 5gr 6 Sachets	Dry	Quarterly	L2-AMD-D2-T6-2	aman	AMAN	4
8901138512392	Himalaya Septilin Suplemen Daya Tahan Tubuh 25 Tablet	Dry	Quarterly	L2-AMD-D2-T6-3	aman	AMAN	2
8997236750514	Strive Energy Gel Mangga Suplemen Kesehatan Suplemen Energi & Olahraga 1 Box	Dry	Quarterly	L2-AMD-D2-T6-4	aman	AMAN	2
8997236750507	STRIVE Markisa Energy Gel 24 gram x 5 sachet 1 pcs Suplemen Energi & Olahraga 1 Box	Dry	Quarterly	L2-AMD-D2-T6-5	aman	AMAN	12
8997236750408	STRIVE Nanas Energy Gel 24 gram x 5 sachet 1 pcs Suplemen Energi & Olahraga 1 Box	Dry	Quarterly	L2-AMD-D2-T6-6	aman	AMAN	2
8992772123068	Adem Sari Minuman Penyejuk 7gr x 5pcs 35 gram	Dry	Quarterly	L2-AMD-D2-T6-7	aman	AMAN	4
8993560157531	Dettol Waterproof Antiseptik Plester Luka 100 Sheets	Dry	Quarterly	L2-AMD-D2-T6-8	aman	AMAN	2
93566414	Blackmores Joint Comfort Suplemen Sendi 30 Kapsul	Dry	Quarterly	L2-AMD-D2-T6-9	aman	AMAN	2
8993014522427	Air Mancur Parcok Minyak Urut 30 ml	Dry	Quarterly	L2-AMD-D3-T1-10	aman	AMAN	4
4987176000552	Vicks Vaporub Sakit Kepala & Flu 50 gram	Dry	Quarterly	L2-AMD-D3-T1-2	aman	AMAN	5
8997235890778	Dehealth Supplies FINEGA Cuka Lemon Suplemen Herbal 250 ml	Dry	Quarterly	L2-AMD-D3-T1-3	aman	AMAN	4
8993014730846	Madurasa Murni Madu Asli Randu Madu Hutan 910 gram	Dry	Quarterly	L2-AMD-D3-T1-4	aman	AMAN	3
769503011851	Coolvita DHA Gummy Suplemen Kesehatan Otak Pouch 10 pcs Suplemen Otak & Fungsi Kognitif 20 gram	Dry	Quarterly	L2-AMD-D3-T1-5	aman	AMAN	2
769503010045	CoolVita Healthy Skin Collagen + Vitamin C Suplemen Kulit Suplemen Kecantikan & Kolagen 10 Tablet	Dry	Quarterly	L2-AMD-D3-T1-7	aman	AMAN	2
8997020781731	Mom Uung Asi Booster Suplemen Ibu Menyusui 60 Kapsul	Dry	Quarterly	L2-AMD-D3-T1-8	aman	AMAN	2
9311770610827	Swisse Beauty Hair Skin Nails Multivitamin Suplemen Kecantikan & Kulit 30 Kapsul	Dry	Quarterly	L2-AMD-D3-T1-9	aman	AMAN	2
8997020781724	Mom Uung Asi Booster Suplemen Ibu Menyusui 30 Kapsul	Dry	Quarterly	L2-AMD-D3-T2-2	aman	AMAN	2
8993883184283	Newlab Brightlogy Glutacoll 5500 PRO Mini Suplemen Kolagen Suplemen Kecantikan & Kolagen 17 gram	Dry	Quarterly	L2-AMD-D3-T2-3	aman	AMAN	2
8999809102812	Natur-E Advanced Vitamin E Dan Astaxanthin Suplemen Kecantikan & Kulit 32 Kapsul	Dry	Quarterly	L2-AMD-D3-T2-4	aman	AMAN	2
8994591006812	CDR Orange Suplemen Tulang Suplemen Tulang & Gigi 2 Strip	Dry	Quarterly	L2-AMD-D3-T2-5	aman	AMAN	4
8999809104496	Natur-E White Suplemen Suplemen Kecantikan & Kulit 32 Kapsul	Dry	Quarterly	L2-AMD-D3-T2-6	aman	AMAN	1
733739012517	NOW Calcium & Magnesium With Vitamin D3 & Zinc Softgel 120 Kapsul	Dry	Quarterly	L2-AMD-D3-T2-7	aman	AMAN	2
8993883184245	Newlab Brightlogy Glutacoll 5500 PRO Suplemen Kolagen Suplemen Kecantikan & Kolagen 17 gram	Dry	Quarterly	L2-AMD-D3-T2-9	aman	AMAN	2
8998777140284	Curcuma Plus Grow Emulsion Suplemen Makanan Rasa Jeruk Suplemen Herbal 400 ml	Dry	Quarterly	L2-AMD-D3-T3-1	aman	AMAN	3
93550178	Blackmores Koala Kids Body Shield Suplemen Kesehatan Suplemen Anak - Daya Tahan Tubuh 60 Kapsul	Dry	Quarterly	L2-AMD-D3-T3-10	aman	AMAN	3
8992695243034	Scotts Emulsion Minyak Ikan Kod Rasa Jeruk Suplemen Suplemen Omega-3 & Minyak Ikan 200 ml	Dry	Quarterly	L2-AMD-D3-T3-2	aman	AMAN	3
8993058307912	EJ Sport Energy Gel Banana Suplemen Olahraga Suplemen Energi & Olahraga 5 pcs	Dry	Quarterly	L2-AMD-D3-T3-3	aman	AMAN	6
8993058308612	EJ Sport Energy Gel Orange Suplemen Olahraga Suplemen Energi & Olahraga 5 pcs	Dry	Quarterly	L2-AMD-D3-T3-4	aman	AMAN	3
8997212420196	Vitabumin Madu & Ikan Gabus Suplemen Nafsu Makan Anak Suplemen Anak - Nafsu Makan 130 ml	Dry	Quarterly	L2-AMD-D3-T3-5	aman	AMAN	2
8998777144152	Fitkom Tablet Hisap Multivitamin Strawberry 21tablet 21 Tablet	Dry	Quarterly	L2-AMD-D3-T4-1	aman	AMAN	2
8998667101302	Renovit Multivitamin Plus Zinc 30 Kapsul	Dry	Quarterly	L2-AMD-D3-T4-10	aman	AMAN	2
733739003652	Now Vitamin D-3 1000 IU 180 Kapsul	Dry	Quarterly	L2-AMD-D3-T4-2	aman	AMAN	3
8998777145654	Fitkom+ Calcigrow Chocomilk Suplemen Kesehatan Tulang Anak Suplemen Anak - Tulang & Gigi 21 Tablet	Dry	Quarterly	L2-AMD-D3-T4-3	aman	AMAN	2
8999809103628	Natur E Act Beauty Nat Vitamin E 300 IU 32 Kapsul	Dry	Quarterly	L2-AMD-D3-T4-4	aman	AMAN	2
8993212111102	Combatrin Jeruk Sirup Obat Cacing 10 ml	Dry	Quarterly	L2-AMD-D3-T4-5	aman	AMAN	4
8997028210349	Toye Cajeput Pulau Buru Minyak Kayu Putih 60 ml	Dry	Quarterly	L2-AMD-D3-T4-6	aman	AMAN	2
8997011910089	Polar Bear Brand Essential Embrocation Minyak Angin 18 ml	Dry	Quarterly	L2-AMD-D3-T4-7	aman	AMAN	3
733739046031	NOW Ashwagandha 450mg Veg Capsules 90 Kapsul	Dry	Quarterly	L2-AMD-D3-T4-8	aman	AMAN	2
8994873000163	Thrombophob Gel Salep Luka dan Memar 20 gram	Dry	Quarterly	L2-AMD-D3-T4-9	aman	AMAN	5
8999908883506	IPI Jeruk Vitamin C 80 Tablet	Dry	Quarterly	L2-AMD-D3-T5-1	aman	AMAN	4
8992003786987	Herbamojo Suplemen Stamina Pria Suplemen Stamina Pria 10 Kapsul	Dry	Quarterly	L2-AMD-D3-T5-10	aman	AMAN	2
8992003786970	Herbamojo Suplemen Stamina Pria 30 Kapsul	Dry	Quarterly	L2-AMD-D3-T5-2	aman	AMAN	4
8999908883605	IPI Vitamin B Complex 80 Tablet	Dry	Quarterly	L2-AMD-D3-T5-3	aman	AMAN	2
8992799100707	Bisolvon Extra Sirup 60 ml	Dry	Quarterly	L2-AMD-D3-T5-4	aman	AMAN	3
8992870712140	Bye Bye Fever Plester Kompres Demam Dewasa 10 Sheets	Dry	Quarterly	L2-AMD-D3-T5-5	aman	AMAN	4
8993176120028	Cap Lang Balsam Aroma Terapi 20 gram	Dry	Quarterly	L2-AMD-D3-T5-7	aman	AMAN	2
8992828881782	Ambeven Kapsul Untuk Wasir 10 Kapsul	Dry	Quarterly	L2-AMD-D3-T5-9	aman	AMAN	4
8992001033243	Vitalong C Vitamin C 500mg 30 Kapsul	Dry	Quarterly	L2-AMD-D3-T6-1	aman	AMAN	2
8993058305215	Komix Herbal Original Obat Batuk 6 Sachets	Dry	Quarterly	L2-AMD-D3-T6-10	aman	AMAN	4
8992863662018	Super Ester-C Botol 90 Tablet	Dry	Quarterly	L2-AMD-D3-T6-2	aman	AMAN	3
8997011370609	Kapsida HS Obat Gatal dan Jerawat 12 Kapsul	Dry	Quarterly	L2-AMD-D3-T6-3	aman	AMAN	1
8935757258935	Nutrimax C Plus Vitamin 30 Tablet	Dry	Quarterly	L2-AMD-D3-T6-5	aman	AMAN	3
8997020781748	Mom Uung Sunflower Lecithin Suplemen Ibu Menyusui 30 Kapsul	Dry	Quarterly	L2-AMD-D3-T6-8	aman	AMAN	2
8993347006847	Microlax Gel Obat Pencahar 5 ml	Dry	Quarterly	L2-AMD-D3-T6-9	aman	AMAN	3
8997021810034	QSAN Anti Bacterial Toilet Seat Sanitizer Spray 60 ml	Dry	Quarterly	L2-AMD-D4-T1-1	aman	AMAN	1
8993417097027	Instance Food Grade Hand Sanitizer 18 ml	Dry	Quarterly	L2-AMD-D4-T1-10	aman	AMAN	4
8994462102087	Wiselie Hand Sanitizer Antiseptic 100 ml	Dry	Quarterly	L2-AMD-D4-T1-2	aman	AMAN	12
8992772265164	Antis Double Action Jeruk Nipis Hand Sanitizer 55 ml	Dry	Quarterly	L2-AMD-D4-T1-4	aman	AMAN	3
8993560156992	Dettol 2in1 Citrus Tea Hand Sanitizer & Surface Spray 50 ml	Dry	Quarterly	L2-AMD-D4-T1-5	aman	AMAN	4
8993417096228	Instance Spray Hand Sanitizer 100 ml	Dry	Quarterly	L2-AMD-D4-T1-6	aman	AMAN	11
8992870710016	Salonpas Ukuran Besar Koyo Pereda Nyeri Otot 4 Sheets	Dry	Quarterly	L2-AMD-D4-T1-7	aman	AMAN	1
8935106526388	Salonpas Gel Patch Koyo Pereda Nyeri 2 Sheets	Dry	Quarterly	L2-AMD-D4-T1-8	aman	AMAN	4
8935106521376	Salonpas Pain Relief Patch 5 Sheets	Dry	Quarterly	L2-AMD-D4-T1-9	aman	AMAN	4
8993176110067	Cap Lang Minyak Kayu Putih 120 ml	Dry	Quarterly	L2-AMD-D4-T2-10	aman	AMAN	8
8997229320045	Cap Ayam Minyak Kayu Putih 150 ml	Dry	Quarterly	L2-AMD-D4-T2-2	aman	AMAN	2
8997916248836	Cap Minyak Tawon EE Minyak Gosok 60 ml	Dry	Quarterly	L2-AMD-D4-T2-3	aman	AMAN	2
8993176721928	Cap Lang Plus Minyak Kayu Putih 60 ml	Dry	Quarterly	L2-AMD-D4-T2-4	aman	AMAN	4
645782172073	Blood MenstruHeat Plester Kompres Hangat Nyeri Haid 1 pcs	Dry	Quarterly	L2-AMD-D4-T2-5	aman	AMAN	12
8992003786451	Herbamojo Suplemen Stamina Pria Suplemen Stamina Pria 60 Kapsul	Dry	Quarterly	L2-AMD-D4-T2-6	aman	AMAN	2
8995227502760	Q-Life Menstrual Care Plester Hangat Untuk Nyeri Haid 1 pcs	Dry	Quarterly	L2-AMD-D4-T2-7	aman	AMAN	12
645782172400	MenstruHeat by Blood Pereda Nyeri Haid 1 pcs	Dry	Quarterly	L2-AMD-D4-T2-8	aman	AMAN	13
4987176018083	Vicks Inhaler Hidung Tersumbat 1 pcs	Dry	Quarterly	L2-AMD-D4-T2-9	aman	AMAN	4
8995201800707	Counterpain Analgesic Cream 120 gram	Dry	Quarterly	L2-AMD-D4-T3-1	aman	AMAN	2
8995201800028	Counterpain Analgesic Pereda Nyeri Otot 30 gram	Dry	Quarterly	L2-AMD-D4-T3-2	aman	AMAN	2
8997021870564	Hot In Cream Salep Nyeri Otot 120 gram	Dry	Quarterly	L2-AMD-D4-T3-3	aman	AMAN	2
8995201800127	Counterpain Cool 60 gram	Dry	Quarterly	L2-AMD-D4-T3-4	aman	AMAN	2
10000000000123	Sanga Sanga Classic Minyak Angin Balur 100 ml	Dry	Quarterly	L2-AMD-D4-T3-5	aman	AMAN	2
8997021870571	Hot in Cream Mengatasi Pegal dan Nyeri Otot 60 gram	Dry	Quarterly	L2-AMD-D4-T3-6	aman	AMAN	5
8999908005304	IPI Vitamin B12 45 Tablet	Dry	Quarterly	L2-AMD-D4-T3-8	aman	AMAN	2
8997021871295	Hot In Cream Strong 120 gram	Dry	Quarterly	L2-AMD-D4-T3-9	aman	AMAN	3
4005800278884	Hansaplast Sensitive 4XL Plester Pasca Operasi dan Luka Besar 5 Sheets	Dry	Quarterly	L2-AMD-D4-T4-1	aman	AMAN	2
8999777018535	Hansaplast Sensitive Steril XXL Plester Luka 5 Sheets	Dry	Quarterly	L2-AMD-D4-T4-10	aman	AMAN	2
8992843121009	Betadine Mouthwash & Gargle 100 ml	Dry	Quarterly	L2-AMD-D4-T4-2	aman	AMAN	6
8999809102577	Natur-E Skin Start Nat Vitamin E 100 IU Suplemen Kecantikan & Kulit 32 Kapsul	Dry	Quarterly	L2-AMD-D4-T4-3	aman	AMAN	1
8999777016142	Hansaplast Kain Elastis Plester Luka 20 Sheets	Dry	Quarterly	L2-AMD-D4-T4-4	aman	AMAN	5
4006000135175	Hansaplast Second Skin Protection Plester Luka 6 Sheets	Dry	Quarterly	L2-AMD-D4-T4-5	aman	AMAN	2
8999777018689	Hansaplast Sensitive Rol Plester Putih 1 pcs	Dry	Quarterly	L2-AMD-D4-T4-6	aman	AMAN	2
8999777001353	Hansaplast Second Skin Protection XL Plester Luka 3 Sheets	Dry	Quarterly	L2-AMD-D4-T4-7	aman	AMAN	2
8999777010782	Hansaplast Salep Luka 20 gram	Dry	Quarterly	L2-AMD-D4-T4-8	aman	AMAN	3
8999777018511	Hansaplast Sensitive Steril XL Plester Luka 1 Pack	Dry	Quarterly	L2-AMD-D4-T4-9	aman	AMAN	2
4005800278860	Hansaplast Sensitive Steril 3XL Plester Luka 5 Sheets	Dry	Quarterly	L2-AMD-D4-T5-1	aman	AMAN	2
8997208160044	Cap Burung Kakak Tua Obat Sakit Gigi 2 ml	Dry	Quarterly	L2-AMD-D4-T5-10	aman	AMAN	2
8997021810072	Sterobac Hand Sanitizer 40 ml	Dry	Quarterly	L2-AMD-D4-T5-4	aman	AMAN	2
8999908904102	Ipi Vitamin D3 1000 IU 70 Tablet	Dry	Quarterly	L2-AMD-D4-T5-6	aman	AMAN	8
8885015220061	Insto Regular Obat Tetes Mata 1 pcs	Dry	Quarterly	L2-AMD-D4-T5-7	aman	AMAN	2
8998898235821	Sido Muncul Natural Fish Oil 1000mg Suplemen Omega-3 & Minyak Ikan 50 Kapsul	Dry	Quarterly	L2-AMD-D4-T5-8	aman	AMAN	2
8993218320508	Sakatonik ABC Rasa Jeruk Suplemen Makanan Anak 30 Tablet	Dry	Quarterly	L2-AMD-D4-T5-9	aman	AMAN	2
8993560022051	Dettol Cairan Antiseptik - Antiseptic Liquid 495 ml	Dry	Quarterly	L2-AMD-D4-T6-1	aman	AMAN	2
8994554001045	Oxycan Oksigen Portable Alat Bantu Pernapasan 500 ml	Dry	Quarterly	L2-AMD-D4-T6-10	aman	AMAN	2
8993560022044	Dettol Cairan Antiseptik Disinfektan 245 ml	Dry	Quarterly	L2-AMD-D4-T6-2	aman	AMAN	3
8999777010768	Hansaplast Antiseptik Pembersih Luka Spray 40 ml	Dry	Quarterly	L2-AMD-D4-T6-4	aman	AMAN	1
10000000004070	Vitalife Magnesium Bisglycinate 500mg Suplemen Kesehatan 30 Kapsul	Dry	Quarterly	L2-AMD-D4-T6-5	aman	AMAN	6
10000000004069	Vitalife Vitamin D3 4000 IU Suplemen Kesehatan 30 Kapsul	Dry	Quarterly	L2-AMD-D4-T6-6	aman	AMAN	2
8992220370068	Orlee Abu 3 Ply Disposable Masker 1 Box 50 pcs	Dry	Quarterly	L2-AMD-D4-T6-8	aman	AMAN	4
8992003786956	Antangin Good Night Sirup Herbal 5 Sachets	Dry	Quarterly	L2-AMD-D4-T6-9	aman	AMAN	5
8997221990017	Uray Madu Murni Alami Botol 875 gram	Dry	Quarterly	L2-AMD-D5-T1-1	aman	AMAN	3
6939527514612	Fufang Ejiao Jiang Obat Penambah Darah dan Memelihara Stamina 12 Bottles	Dry	Quarterly	L2-AMD-D5-T1-10	aman	AMAN	2
8997221990024	Uray Madu Murni Alami Botol 450 gram	Dry	Quarterly	L2-AMD-D5-T1-2	aman	AMAN	1
8992918165020	Nusantara Madu Randu Murni 250 ml	Dry	Quarterly	L2-AMD-D5-T1-3	aman	AMAN	2
8997029980807	Quick Fresh Madu Asli Jar 1 kg	Dry	Quarterly	L2-AMD-D5-T1-4	aman	AMAN	2
8997029980814	Quick Fresh Madu Asli Botol 500 gram	Dry	Quarterly	L2-AMD-D5-T1-5	aman	AMAN	2
8997021872216	Madu Tj Madu Murni Pouch 500 gram	Dry	Quarterly	L2-AMD-D5-T1-6	aman	AMAN	2
6281073210143	Al Shifa Natural Honey 250 gram	Dry	Quarterly	L2-AMD-D5-T1-7	aman	AMAN	3
6281073210242	Paket Al Shifa Natural Honey 1 kg + 250 gram 1 Pack	Dry	Quarterly	L2-AMD-D5-T1-8	aman	AMAN	2
6281073211065	Al Shifa Madu Natural Squeeze Botol  250 gram	Dry	Quarterly	L2-AMD-D5-T1-9	aman	AMAN	2
9403118000053	Airborne Clover Madu Murni 500 gram	Dry	Quarterly	L2-AMD-D5-T2-1	aman	AMAN	3
8997029982535	Quick Fresh Squeeze Me Madu Asli Botol 120 gram	Dry	Quarterly	L2-AMD-D5-T2-10	aman	AMAN	3
8997012032520	Madu Enak Manuka MGO50+ Madu Asli 250 gram	Dry	Quarterly	L2-AMD-D5-T2-2	aman	AMAN	3
8993365125032	Madu TJ Super Botol 500 gram	Dry	Quarterly	L2-AMD-D5-T2-3	aman	AMAN	3
8993365132535	Madu Tj Madu Murni Botol 250 gram	Dry	Quarterly	L2-AMD-D5-T2-4	aman	AMAN	3
8993365131538	Madu Tj Madu Murni Botol 150 gram	Dry	Quarterly	L2-AMD-D5-T2-5	aman	AMAN	3
8997221990154	Uray Squeeze Madu Murni Alami Tube 150 gram	Dry	Quarterly	L2-AMD-D5-T2-6	aman	AMAN	14
916349	Forest Honey Madu Murni Astro Goods 265 gram	Dry	Quarterly	L2-AMD-D5-T2-7	aman	AMAN	6
8997221990086	Uray Raw Madu Murni Alami Box 10 Stick	Dry	Quarterly	L2-AMD-D5-T2-8	aman	AMAN	8
8997221990093	Uray Madu & Jahe Madu Sachet 10 sticks x 12 gram 1 Box	Dry	Quarterly	L2-AMD-D5-T2-9	aman	AMAN	3
8997235180176	Honey Go Dengan Sendok Madu Murni Box 12 Sachets	Dry	Quarterly	L2-AMD-D5-T3-1	aman	AMAN	4
8998777140062	Curcuma Plus Emulsion Suplemen Herbal 200 ml	Dry	Quarterly	L2-AMD-D5-T3-10	aman	AMAN	3
8994573590254	Sangobion Zat Besi, Vitamin, dan Mineral Suplemen Kesehatan Suplemen Penambah Darah 10 Strips	Dry	Quarterly	L2-AMD-D5-T3-2	aman	AMAN	2
8997012033411	Madu Enak Manuka MGO50 Madu Asli Box 10 Stick	Dry	Quarterly	L2-AMD-D5-T3-3	aman	AMAN	4
8993365170032	Madu TJ Original Madu Murni Box 12 Sachets	Dry	Quarterly	L2-AMD-D5-T3-4	aman	AMAN	3
6901482849283	Lo Han Kuo Infusion Obat Herbal Panas Dalam 168 gram	Dry	Quarterly	L2-AMD-D5-T3-5	aman	AMAN	5
8998777144145	Fitkom+ Immuno Suplemen Daya Tahan Tubuh 30tablet 1 Bottle	Dry	Quarterly	L2-AMD-D5-T3-8	aman	AMAN	2
8993430153472	Vaporin Inhalasi Obat Flu dan Pilek 10 Kapsul	Dry	Quarterly	L2-AMD-D5-T3-9	aman	AMAN	1
8995201800080	Tempra Drops Anggur 0-2 Tahun Paracetamol Anak 15 ml	Dry	Quarterly	L2-AMD-D5-T4-1	aman	AMAN	5
8999908000101	Neo Rheumacyl 20 Tablet	Dry	Quarterly	L2-AMD-D5-T4-10	aman	AMAN	3
8995201800141	Tempra Forte Orange +6 Tahun Paracetamol Anak 60 ml	Dry	Quarterly	L2-AMD-D5-T4-2	aman	AMAN	5
8995201800974	Tempra Syrup Anggur 2-6 Tahun Paracetamol Anak 30 ml	Dry	Quarterly	L2-AMD-D5-T4-3	aman	AMAN	4
8995201800097	Tempra Syrup Anggur 2-6 Tahun Paracetamol Anak 60 ml	Dry	Quarterly	L2-AMD-D5-T4-4	aman	AMAN	2
8992916311702	Pedialyte Original Larutan Elektrolit Untuk Dehidrasi Bayi Dan Anak 500 ml	Dry	Quarterly	L2-AMD-D5-T4-5	aman	AMAN	3
8992003782453	OB Herbal Plus Madu Sirup Obat Batuk Herbal 60 ml	Dry	Quarterly	L2-AMD-D5-T4-6	aman	AMAN	2
8992799658178	Bisolvon Kids Sirup Obat Batuk Anak 60 ml	Dry	Quarterly	L2-AMD-D5-T4-7	aman	AMAN	3
8995201800103	Tempra Syrup Anggur 2-6 Tahun Paracetamol Anak 100 ml	Dry	Quarterly	L2-AMD-D5-T4-8	aman	AMAN	3
319274810053	Sanmol Drops Paracetamol Bayi 15 ml	Dry	Quarterly	L2-AMD-D5-T4-9	aman	AMAN	2
8992870712126	Bye Bye Fever Plester Kompres Demam Bayi 10 Sheets	Dry	Quarterly	L2-AMD-D5-T5-10	aman	AMAN	2
8998866627672	So Fresh Citrus Roll On Minyak Angin Aromatherapy 10 ml	Dry	Quarterly	L2-AMD-D5-T5-2	aman	AMAN	4
8998866627658	So Fresh Euacalyptus Aromatheraphy Minyak Angin 10 ml	Dry	Quarterly	L2-AMD-D5-T5-3	aman	AMAN	2
8997021870014	Freshcare Citrus Minyak Angin 10 ml	Dry	Quarterly	L2-AMD-D5-T5-4	aman	AMAN	2
6888245870091	Die Da Yao Jing Obat Merah Luka dan Memar 30 ml	Dry	Quarterly	L2-AMD-D5-T5-5	aman	AMAN	2
8997021870151	Freshcare Strong Minyak Angin Roll On 10 ml	Dry	Quarterly	L2-AMD-D5-T5-6	aman	AMAN	2
8994472000038	Minyak Angin Cap Kapak 10 ml	Dry	Quarterly	L2-AMD-D5-T5-7	aman	AMAN	2
8997234600408	Four Season Medicated Oil Autumn Minyak Angin Roll On 10 ml	Dry	Quarterly	L2-AMD-D5-T5-8	aman	AMAN	2
081364361686	Nin Jiom Pei Pa Koa Obat Batuk Cap Ibu dan Anak 300 ml	Dry	Quarterly	L2-AMD-D5-T6-1	aman	AMAN	2
8994388145946	Rhinos Junior Sirup Obat Flu 60 ml	Dry	Quarterly	L2-AMD-D5-T6-10	aman	AMAN	4
081364361693	Obat Batuk Cap Ibu dan Anak 150 ml	Dry	Quarterly	L2-AMD-D5-T6-2	aman	AMAN	3
081364361709	Nin Jiom Pei Pa Koa Sirup Obat Batuk Cap Ibu & Anak 75 ml	Dry	Quarterly	L2-AMD-D5-T6-3	aman	AMAN	11
8999809701190	Silex Obat Batuk Sirup 100 ml	Dry	Quarterly	L2-AMD-D5-T6-4	aman	AMAN	3
8994388103762	Herbakof Sirup Obat Batuk Herbal 60 ml	Dry	Quarterly		aman	AMAN	0
8993113011051	OBH Combi Menthol Obat Batuk Berdahak 100 ml	Dry	Quarterly	L2-AMD-D5-T6-6	aman	AMAN	7
8992799144015	Bisolvon Solution Obat Batuk Berdahak 50 ml	Dry	Quarterly	L2-AMD-D5-T6-7	aman	AMAN	2
8998777145593	Imboost Cough Obat Batuk 60 ml	Dry	Quarterly	L2-AMD-D5-T6-8	aman	AMAN	4
8998667300491	Siladex Sirup Obat Batuk Berdahak 60 ml	Dry	Quarterly	L2-AMD-D5-T6-9	aman	AMAN	3
8992112011031	Enervon-C Multivitamin Suplemen Daya Tahan Tubuh 30 Kaplet	Dry	Quarterly	L2-AMD-D6-T1-1	aman	AMAN	4
6920560420268	Golden Throat Lozenge Permen Pereda Sakit Tenggorokan 12 Butir	Dry	Quarterly	L2-AMD-D6-T1-10	aman	AMAN	3
8998898101416	Tolak Angin Cair Obat Herbal Masuk Angin 1 Box 5 Sachets	Dry	Quarterly	L2-AMD-D6-T1-2	aman	AMAN	39
8997234600217	Four Season Medicated Oil Winter Minyak Angin Roll On 10 ml	Dry	Quarterly	L2-AMD-D6-T1-3	aman	AMAN	2
3331300007190	Sterimar Nose Hygiene Baby Nasal Spray 50 ml	Dry	Quarterly	L2-AMD-D6-T1-4	aman	AMAN	2
8999777018436	Hansaplast Aqua Protect XL Plester Luka Kedap Air 1 Pack	Dry	Quarterly	L2-AMD-D6-T1-5	aman	AMAN	4
8998898336412	Tolak Angin Bebas Gula Royal Jelly Obat Herbal Masuk Angin 5 sachets 1 Box	Dry	Quarterly	L2-AMD-D6-T1-6	aman	AMAN	13
8998898280418	Tolak Angin Flu Obat Flu Batuk Demam Pusing 5 sachets 1 Box	Dry	Quarterly	L2-AMD-D6-T1-7	aman	AMAN	10
6974352532219	Dettol Multipurpose White Peach & Grapefruit Disinfectant Liquid 1000 ml	Dry	Quarterly	L2-AMD-D6-T1-8	aman	AMAN	2
8992821100453	Rohto Dry Fresh Obat Tetes Mata 7 ml	Dry	Quarterly	L2-AMD-D6-T1-9	aman	AMAN	4
8997021871516	FreshCare Press & Relax Strong 10 ml	Dry	Quarterly	L2-AMD-D6-T2-1	aman	AMAN	2
4987072022306	Koolfever Plester Kompres Demam Bayi 1 Sachet	Dry	Quarterly	L2-AMD-D6-T2-10	aman	AMAN	12
8992772613071	Plossa Blister Press & Soothe Eucalyptus Minyak Angin 10 ml	Dry	Quarterly	L2-AMD-D6-T2-2	aman	AMAN	3
8992772613064	Plossa Blister Press & Soothe Bluemountain Minyak Angin 10 ml	Dry	Quarterly	L2-AMD-D6-T2-3	aman	AMAN	3
8997021873220	FreshCare Smash Matcha Inhaler dan Minyak Angin 8 ml	Dry	Quarterly	L2-AMD-D6-T2-6	aman	AMAN	14
8999809104731	Imunped Sirup Suplemen Makanan Anak Suplemen Anak - Daya Tahan Tubuh 120 ml	Dry	Quarterly	L2-AMD-D6-T2-8	aman	AMAN	3
8993014409421	Air Mancur Selapan Jamu Bersalin Lengkap 1 pcs	Dry	Quarterly	L2-AMD-D6-T2-9	aman	AMAN	2
4987072042427	Koolfever Plester Kompres Demam Dewasa 1 Sachet	Dry	Quarterly	L2-AMD-D6-T3-1	aman	AMAN	34
733739006905	Now Foods C-1000 Veg Vitamin 100 Kapsul	Dry	Quarterly	L2-AMD-D6-T3-2	aman	AMAN	1
4987176316875	Iliadin Obat Semprot Hidung Dewasa 10 ml	Dry	Quarterly	L2-AMD-D6-T3-3	aman	AMAN	2
8995232700403	Ketomed 2% Cream Salep Kulit Panu, Kurap, Kudis, Kutu Air 15 gram	Dry	Quarterly	L2-AMD-D6-T3-4	aman	AMAN	3
4897016459016	Shen Nong Si Four Season Minyak Angin 20 ml	Dry	Quarterly	L2-AMD-D6-T3-5	aman	AMAN	2
8992003782347	Antangin JRG Madu Meredakan Masuk Angin 12 Sachets 1 Box	Dry	Quarterly	L2-AMD-D6-T3-6	aman	AMAN	3
8993176720808	Cap Lang Aromatherapy Lavender Minyak Kayu Putih 60 ml	Dry	Quarterly	L2-AMD-D6-T3-7	aman	AMAN	2
8993014522328	Air Mancur Param Kocok Minyak Urut Pegal Linu 1 Bottle	Dry	Quarterly	L2-AMD-D6-T3-9	aman	AMAN	1
8999908922809	IPI Mineral Zinc Plus 45 Tablet	Dry	Quarterly	L2-AMD-D6-T4-1	aman	AMAN	4
8993176110104	Cap Lang GPU Citronella Minyak Urut 60 ml	Dry	Quarterly	L2-AMD-D6-T4-10	aman	AMAN	2
8992870110137	Salonpas Gel Nyeri Otot 30 gram	Dry	Quarterly	L2-AMD-D6-T4-2	aman	AMAN	2
9556162202017	Brand's Saripati Ayam Original Suplemen Makanan Suplemen Herbal 70 gram	Dry	Quarterly	L2-AMD-D6-T4-3	aman	AMAN	5
10000000000662	Propolis Hepro Atasi TBC, Asma, Sinusitis, dan Sesak Nafas 10 ml	Dry	Quarterly	L2-AMD-D6-T4-4	aman	AMAN	3
8992846223793	Akurat Compact Strip Alat Tes Kehamilan 1 pcs	Dry	Quarterly	L2-AMD-D6-T4-6	aman	AMAN	7
8997021870090	Fresh Care Lavender Minyak Angin Roll On 10 ml	Dry	Quarterly	L2-AMD-D6-T4-7	aman	AMAN	4
9311770609166	Swisse Ultivite E-sential Multivitamin Kesehatan Daya Tahan Tubuh Multivitamin & Mineral 30 Kapsul	Dry	Quarterly	L2-AMD-D6-T4-8	aman	AMAN	2
8992003000038	Herbana Little Lila Obat Batuk Anak 12stick 1 pcs	Dry	Quarterly	L2-AMD-D6-T4-9	aman	AMAN	7
8995154600010	Tjing Tjau Balsem 36 gram	Dry	Quarterly	L2-AMD-D6-T5-10	aman	AMAN	3
8993478101077	Actifed Plus Expectorant Sirup Obat Pilek dan Batuk Berdahak 60 ml	Dry	Quarterly	L2-AMD-D6-T5-2	aman	AMAN	6
8993430101107	Cooling 5 Spray Cool Mint 15 ml	Dry	Quarterly	L2-AMD-D6-T5-3	aman	AMAN	1
8998667000964	Renovit Gold Multivitamin 30 Kapsul	Dry	Quarterly	L2-AMD-D6-T5-4	aman	AMAN	2
8885015220078	Insto Dry Eyes Obat Tetes Mata 7 ml	Dry	Quarterly	L2-AMD-D6-T5-5	aman	AMAN	3
8993319190499	Olaif Double Seal Ziplock Kapasitas 3.5 L Size 25 x 32 cm Penyimpanan Makanan 1 pcs	Dry	Quarterly	L2-AMD-D6-T5-6	aman	AMAN	2
8992003783429	OB Herbal Plus Madu Sirup Obat Batuk Herbal 100 ml	Dry	Quarterly	L2-AMD-D6-T5-7	aman	AMAN	3
8999908869203	Sos Antiseptic Liquid 250 ml	Dry	Quarterly	L2-AMD-D6-T5-8	aman	AMAN	2
733739006707	Now Foods C-500 With Rose Hips 100 Tablet	Dry	Quarterly	L2-AMD-D6-T5-9	aman	AMAN	2
8998898151442	Sidomuncul Tolak Angin Anak Obat Herbal Masuk Angin Box 12 Sachets	Dry	Quarterly	L2-AMD-D6-T6-1	aman	AMAN	2
8993058304416	Komix Herbal Original Obat Batuk Tube 1 Pack 60 ml	Dry	Quarterly	L2-AMD-D6-T6-10	aman	AMAN	3
8885015220306	Insto Cool 7.5ml 1 pcs	Dry	Quarterly	L2-AMD-D6-T6-4	aman	AMAN	3
93566483	Blackmores Multivitamins+Minerals Suplemen Makanan Tablet Btl 60 Tablet	Dry	Quarterly	L2-AMD-D6-T6-5	aman	AMAN	3
8993430101497	Cooling 5 Spray Cherry Antiseptik Mulut dan Tenggorokan 15 ml	Dry	Quarterly	L2-AMD-D6-T6-6	aman	AMAN	3
8998898842104	Sido Muncul Vitamin C 1000 Serbuk Lemon Suplemen Daya Tahan Tubuh 6 Sachets	Dry	Quarterly	L2-AMD-D6-T6-7	aman	AMAN	7
517436	LOVEYOUFULL Flyer				aman	AMAN	0
8990114000596	Campina Concerto Icownic Ice Cream x Ultra Milk 80 ml				aman	AMAN	0
8997214320845	Rollover Reaction DEWDROP! Bahama Lip and Cheek Tint 4 gram				aman	AMAN	0
8992759550016	Nice Tisu Dapur Emboss 200 Helai 2 Rolls 2 Rolls				aman	AMAN	0
089686060287	Pop Mie Korean Soup Noodle Spicy Ramyeon Mie Instan 71 gram				aman	AMAN	0
8999999001124	Lifebuoy Mild Care Antibacterial Body Wash 240 ml				aman	AMAN	0
089686611908	Qtela Keripik Tempe Original 55 gram	Dry	Quarterly	L2-AMD-F6-T5-1	kena AIF	AMAN	11
920356	Dimsum Inc Shiumay 12 pcs 300 gram				aman	AMAN	0
8998866203807	Mie Sedaap Kuah Ayam Nampool Mie Instan Cup 75 gram				aman	AMAN	0
710497444415	Tempat Sampah Edge Pastel 1 pcs	Dry	Quarterly	L3-AMD-B12-T1-8	aman	AMAN	2
1107060006001	Harvest Goods Xmas Glory Red Wrapping Paper 1 pcs				aman	AMAN	0
4984824343092	Panasonic Baterai Jam Kancing CR2025 1 pcs				aman	AMAN	0
8806390500050	ILLIYOON Ceramide Ato Cream Pelembab Wajah 200 ml	Dry	Quarterly	L3-AMD-F6-T5-2	aman	AMAN	2
10000000003760	Sendok Pudding Astro Goods 10x2.5cm 1 pcs				aman	AMAN	0
8992871020138	Raine Beauty Lipslick Tinted Oil Secret Weapon Lip Oil 5 ml				aman	AMAN	0`;

export function parseHizkiaExcelData(): ParsedHizkiaItem[] {
  const lines = RAW_HIZKIA_EXCEL_TEXT.trim().split('\n');
  const items: ParsedHizkiaItem[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length >= 8) {
      const sku = parts[0]?.trim() || '';
      const productName = parts[1]?.trim() || 'Produk Astro';
      const productType = parts[2]?.trim() || 'Dry';
      const frequency = parts[3]?.trim() || 'Weekly';
      const sloc = parts[4]?.trim() || 'L2-AMD-GENERAL';
      const stockAvail = parseInt(parts[7]?.trim() || '0', 10) || 0;

      if (sku && sku !== 'x') {
        items.push({
          sku,
          productName,
          productType,
          frequency,
          sloc,
          stockAvail: isNaN(stockAvail) ? 0 : stockAvail,
        });
      }
    }
  }
  return items;
}

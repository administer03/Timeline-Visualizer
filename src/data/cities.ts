import type { Lang } from './types';
import { haversineKm } from '../map/geo';

// Compact offline world city gazetteer: [enCity, thCity, enCountry, thCountry, lat, lng]
type CityTuple = [string, string, string, string, number, number];

const CITIES: CityTuple[] = [
  // Thailand
  ['Bangkok', 'กรุงเทพมหานคร', 'Thailand', 'ไทย', 13.7563, 100.5018],
  ['Chiang Mai', 'เชียงใหม่', 'Thailand', 'ไทย', 18.7883, 98.9853],
  ['Chiang Rai', 'เชียงราย', 'Thailand', 'ไทย', 19.9105, 99.8406],
  ['Lamphun', 'ลำพูน', 'Thailand', 'ไทย', 18.5745, 99.0087],
  ['Lampang', 'ลำปาง', 'Thailand', 'ไทย', 18.2888, 99.4909],
  ['Mae Hong Son', 'แม่ฮ่องสอน', 'Thailand', 'ไทย', 19.302, 97.9654],
  ['Pai', 'ปาย', 'Thailand', 'ไทย', 19.3582, 98.4405],
  ['Nan', 'น่าน', 'Thailand', 'ไทย', 18.7756, 100.773],
  ['Phrae', 'แพร่', 'Thailand', 'ไทย', 18.1446, 100.1403],
  ['Phayao', 'พะเยา', 'Thailand', 'ไทย', 19.1665, 99.9019],
  ['Uttaradit', 'อุตรดิตถ์', 'Thailand', 'ไทย', 17.6201, 100.0993],
  ['Sukhothai', 'สุโขทัย', 'Thailand', 'ไทย', 17.0056, 99.8264],
  ['Phitsanulok', 'พิษณุโลก', 'Thailand', 'ไทย', 16.8211, 100.2659],
  ['Tak', 'ตาก', 'Thailand', 'ไทย', 16.884, 99.1259],
  ['Nakhon Sawan', 'นครสวรรค์', 'Thailand', 'ไทย', 15.703, 100.1372],
  ['Phetchabun', 'เพชรบูรณ์', 'Thailand', 'ไทย', 16.419, 101.1591],
  ['Ayutthaya', 'พระนครศรีอยุธยา', 'Thailand', 'ไทย', 14.3532, 100.5689],
  ['Nonthaburi', 'นนทบุรี', 'Thailand', 'ไทย', 13.8621, 100.5144],
  ['Pathum Thani', 'ปทุมธานี', 'Thailand', 'ไทย', 14.0208, 100.525],
  ['Samut Prakan', 'สมุทรปราการ', 'Thailand', 'ไทย', 13.5991, 100.5998],
  ['Nakhon Pathom', 'นครปฐม', 'Thailand', 'ไทย', 13.8196, 100.0443],
  ['Kanchanaburi', 'กาญจนบุรี', 'Thailand', 'ไทย', 14.0228, 99.5328],
  ['Ratchaburi', 'ราชบุรี', 'Thailand', 'ไทย', 13.5283, 99.8134],
  ['Phetchaburi', 'เพชรบุรี', 'Thailand', 'ไทย', 13.1119, 99.9398],
  ['Hua Hin', 'หัวหิน', 'Thailand', 'ไทย', 12.5684, 99.9577],
  ['Chonburi', 'ชลบุรี', 'Thailand', 'ไทย', 13.3611, 100.9847],
  ['Pattaya', 'พัทยา', 'Thailand', 'ไทย', 12.9236, 100.8825],
  ['Rayong', 'ระยอง', 'Thailand', 'ไทย', 12.6814, 101.2816],
  ['Chanthaburi', 'จันทบุรี', 'Thailand', 'ไทย', 12.6113, 102.1038],
  ['Trat', 'ตราด', 'Thailand', 'ไทย', 12.2428, 102.5175],
  ['Khao Yai', 'เขาใหญ่', 'Thailand', 'ไทย', 14.4396, 101.3724],
  ['Nakhon Ratchasima', 'นครราชสีมา', 'Thailand', 'ไทย', 14.9799, 102.0978],
  ['Khon Kaen', 'ขอนแก่น', 'Thailand', 'ไทย', 16.4322, 102.8236],
  ['Udon Thani', 'อุดรธานี', 'Thailand', 'ไทย', 17.4138, 102.7872],
  ['Nong Khai', 'หนองคาย', 'Thailand', 'ไทย', 17.8783, 102.7413],
  ['Loei', 'เลย', 'Thailand', 'ไทย', 17.486, 101.7223],
  ['Ubon Ratchathani', 'อุบลราชธานี', 'Thailand', 'ไทย', 15.2287, 104.8564],
  ['Buriram', 'บุรีรัมย์', 'Thailand', 'ไทย', 14.993, 103.1029],
  ['Chumphon', 'ชุมพร', 'Thailand', 'ไทย', 10.493, 99.18],
  ['Surat Thani', 'สุราษฎร์ธานี', 'Thailand', 'ไทย', 9.1382, 99.3217],
  ['Koh Samui', 'เกาะสมุย', 'Thailand', 'ไทย', 9.512, 100.0136],
  ['Phuket', 'ภูเก็ต', 'Thailand', 'ไทย', 7.8804, 98.3923],
  ['Krabi', 'กระบี่', 'Thailand', 'ไทย', 8.0863, 98.9063],
  ['Phang Nga', 'พังงา', 'Thailand', 'ไทย', 8.4501, 98.5255],
  ['Nakhon Si Thammarat', 'นครศรีธรรมราช', 'Thailand', 'ไทย', 8.4304, 99.9631],
  ['Trang', 'ตรัง', 'Thailand', 'ไทย', 7.5563, 99.6114],
  ['Hat Yai', 'หาดใหญ่', 'Thailand', 'ไทย', 7.0086, 100.4747],
  ['Songkhla', 'สงขลา', 'Thailand', 'ไทย', 7.1897, 100.5954],

  // Taiwan
  ['Taipei', 'ไทเป', 'Taiwan', 'ไต้หวัน', 25.033, 121.5654],
  ['New Taipei', 'นิวไทเป', 'Taiwan', 'ไต้หวัน', 25.012, 121.4657],
  ['Taoyuan', 'เถาหยวน', 'Taiwan', 'ไต้หวัน', 24.9936, 121.301],
  ['Keelung', 'จีหลง', 'Taiwan', 'ไต้หวัน', 25.1276, 121.7392],
  ['Hsinchu', 'ซินจู๋', 'Taiwan', 'ไต้หวัน', 24.8138, 120.9675],
  ['Taichung', 'ไถจง', 'Taiwan', 'ไต้หวัน', 24.1477, 120.6736],
  ['Nantou', 'หนานโถว', 'Taiwan', 'ไต้หวัน', 23.9157, 120.6639],
  ['Chiayi', 'เจียอี้', 'Taiwan', 'ไต้หวัน', 23.4801, 120.4491],
  ['Tainan', 'ไถหนาน', 'Taiwan', 'ไต้หวัน', 22.9999, 120.2269],
  ['Kaohsiung', 'เกาสง', 'Taiwan', 'ไต้หวัน', 22.6273, 120.3014],
  ['Yilan', 'อี๋หลาน', 'Taiwan', 'ไต้หวัน', 24.757, 121.753],
  ['Hualien', 'ฮวาเหลียน', 'Taiwan', 'ไต้หวัน', 23.9911, 121.6112],
  ['Taitung', 'ไถตง', 'Taiwan', 'ไต้หวัน', 22.7583, 121.1444],
  ['Kenting', 'เขิ่นติง', 'Taiwan', 'ไต้หวัน', 21.9465, 120.7975],

  // East Asia
  ['Tokyo', 'โตเกียว', 'Japan', 'ญี่ปุ่น', 35.6762, 139.6503],
  ['Yokohama', 'โยโกฮาม่า', 'Japan', 'ญี่ปุ่น', 35.4437, 139.638],
  ['Osaka', 'โอซาก้า', 'Japan', 'ญี่ปุ่น', 34.6937, 135.5023],
  ['Kyoto', 'เกียวโต', 'Japan', 'ญี่ปุ่น', 35.0116, 135.7681],
  ['Kobe', 'โกเบ', 'Japan', 'ญี่ปุ่น', 34.6901, 135.1956],
  ['Nara', 'นารา', 'Japan', 'ญี่ปุ่น', 34.6851, 135.8048],
  ['Nagoya', 'นาโกย่า', 'Japan', 'ญี่ปุ่น', 35.1815, 136.9066],
  ['Sapporo', 'ซัปโปโร', 'Japan', 'ญี่ปุ่น', 43.0618, 141.3545],
  ['Fukuoka', 'ฟุกุโอกะ', 'Japan', 'ญี่ปุ่น', 33.5902, 130.4017],
  ['Hiroshima', 'ฮิโรชิม่า', 'Japan', 'ญี่ปุ่น', 34.3853, 132.4553],
  ['Sendai', 'เซนได', 'Japan', 'ญี่ปุ่น', 38.2682, 140.8694],
  ['Naha', 'นาฮะ', 'Japan', 'ญี่ปุ่น', 26.2124, 127.6809],
  ['Kanazawa', 'คานาซาวะ', 'Japan', 'ญี่ปุ่น', 36.5613, 136.6562],
  ['Seoul', 'โซล', 'South Korea', 'เกาหลีใต้', 37.5665, 126.978],
  ['Incheon', 'อินชอน', 'South Korea', 'เกาหลีใต้', 37.4563, 126.7052],
  ['Busan', 'ปูซาน', 'South Korea', 'เกาหลีใต้', 35.1796, 129.0756],
  ['Jeju', 'เชจู', 'South Korea', 'เกาหลีใต้', 33.4996, 126.5312],
  ['Daegu', 'แทกู', 'South Korea', 'เกาหลีใต้', 35.8714, 128.6014],
  ['Hong Kong', 'ฮ่องกง', 'Hong Kong', 'ฮ่องกง', 22.3193, 114.1694],
  ['Macau', 'มาเก๊า', 'Macau', 'มาเก๊า', 22.1987, 113.5439],
  ['Shanghai', 'เซี่ยงไฮ้', 'China', 'จีน', 31.2304, 121.4737],
  ['Beijing', 'ปักกิ่ง', 'China', 'จีน', 39.9042, 116.4074],
  ['Shenzhen', 'เซินเจิ้น', 'China', 'จีน', 22.5431, 114.0579],
  ['Guangzhou', 'กว่างโจว', 'China', 'จีน', 23.1291, 113.2644],
  ['Chengdu', 'เฉิงตู', 'China', 'จีน', 30.5728, 104.0668],
  ['Chongqing', 'ฉงชิ่ง', 'China', 'จีน', 29.4316, 106.9123],
  ['Kunming', 'คุนหมิง', 'China', 'จีน', 24.8801, 102.8329],
  ['Hangzhou', 'หางโจว', 'China', 'จีน', 30.2741, 120.1551],
  ['Xi\'an', 'ซีอาน', 'China', 'จีน', 34.3416, 108.9398],
  ['Xiamen', 'เซี่ยเหมิน', 'China', 'จีน', 24.4798, 118.0894],

  // Southeast Asia
  ['Singapore', 'สิงคโปร์', 'Singapore', 'สิงคโปร์', 1.3521, 103.8198],
  ['Kuala Lumpur', 'กัวลาลัมเปอร์', 'Malaysia', 'มาเลเซีย', 3.139, 101.6869],
  ['Penang', 'ปีนัง', 'Malaysia', 'มาเลเซีย', 5.4141, 100.3288],
  ['Johor Bahru', 'ยะโฮร์บาห์รู', 'Malaysia', 'มาเลเซีย', 1.4927, 103.7414],
  ['Kota Kinabalu', 'โกตากินาบาลู', 'Malaysia', 'มาเลเซีย', 5.9804, 116.0735],
  ['Hanoi', 'ฮานอย', 'Vietnam', 'เวียดนาม', 21.0285, 105.8542],
  ['Ho Chi Minh City', 'โฮจิมินห์', 'Vietnam', 'เวียดนาม', 10.8231, 106.6297],
  ['Da Nang', 'ดานัง', 'Vietnam', 'เวียดนาม', 16.0544, 108.2022],
  ['Nha Trang', 'ญาจาง', 'Vietnam', 'เวียดนาม', 12.2388, 109.1967],
  ['Phu Quoc', 'ฟูก๊วก', 'Vietnam', 'เวียดนาม', 10.2899, 103.984],
  ['Vientiane', 'เวียงจันทน์', 'Laos', 'ลาว', 17.9757, 102.6331],
  ['Luang Prabang', 'หลวงพระบาง', 'Laos', 'ลาว', 19.8833, 102.1347],
  ['Phnom Penh', 'พนมเปญ', 'Cambodia', 'กัมพูชา', 11.5564, 104.9282],
  ['Siem Reap', 'เสียมราฐ', 'Cambodia', 'กัมพูชา', 13.3633, 103.8564],
  ['Yangon', 'ย่างกุ้ง', 'Myanmar', 'เมียนมา', 16.8661, 96.1951],
  ['Mandalay', 'มัณฑะเลย์', 'Myanmar', 'เมียนมา', 21.9588, 96.0891],
  ['Jakarta', 'จาการ์ตา', 'Indonesia', 'อินโดนีเซีย', -6.2088, 106.8456],
  ['Bali (Denpasar)', 'บาหลี', 'Indonesia', 'อินโดนีเซีย', -8.6705, 115.2126],
  ['Yogyakarta', 'ยอกยาการ์ตา', 'Indonesia', 'อินโดนีเซีย', -7.7956, 110.3695],
  ['Surabaya', 'สุราบายา', 'Indonesia', 'อินโดนีเซีย', -7.2575, 112.7521],
  ['Manila', 'มะนิลา', 'Philippines', 'ฟิลิปปินส์', 14.5995, 120.9842],
  ['Cebu', 'เซบู', 'Philippines', 'ฟิลิปปินส์', 10.3157, 123.8854],

  // South Asia & Middle East
  ['New Delhi', 'นิวเดลี', 'India', 'อินเดีย', 28.6139, 77.209],
  ['Mumbai', 'มุมไบ', 'India', 'อินเดีย', 19.076, 72.8777],
  ['Bengaluru', 'เบงกาลูรู', 'India', 'อินเดีย', 12.9716, 77.5946],
  ['Kathmandu', 'กาฐมาณฑุ', 'Nepal', 'เนปาล', 27.7172, 85.324],
  ['Colombo', 'โคลัมโบ', 'Sri Lanka', 'ศรีลังกา', 6.9271, 79.8612],
  ['Dubai', 'ดูไบ', 'UAE', 'สหรัฐอาหรับเอมิเรตส์', 25.2048, 55.2708],
  ['Abu Dhabi', 'อาบูดาบี', 'UAE', 'สหรัฐอาหรับเอมิเรตส์', 24.4539, 54.3773],
  ['Doha', 'โดฮา', 'Qatar', 'กาตาร์', 25.2854, 51.531],
  ['Istanbul', 'อิสตันบูล', 'Turkey', 'ตุรกี', 41.0082, 28.9784],
  ['Cairo', 'ไคโร', 'Egypt', 'อียิปต์', 30.0444, 31.2357],

  // Europe
  ['London', 'ลอนดอน', 'United Kingdom', 'สหราชอาณาจักร', 51.5074, -0.1278],
  ['Edinburgh', 'เอดินบะระ', 'United Kingdom', 'สหราชอาณาจักร', 55.9533, -3.1883],
  ['Manchester', 'แมนเชสเตอร์', 'United Kingdom', 'สหราชอาณาจักร', 53.4808, -2.2426],
  ['Paris', 'ปารีส', 'France', 'ฝรั่งเศส', 48.8566, 2.3522],
  ['Nice', 'นีซ', 'France', 'ฝรั่งเศส', 43.7102, 7.262],
  ['Lyon', 'ลียง', 'France', 'ฝรั่งเศส', 45.764, 4.8357],
  ['Amsterdam', 'อัมสเตอร์ดัม', 'Netherlands', 'เนเธอร์แลนด์', 52.3676, 4.9041],
  ['Brussels', 'บรัสเซลส์', 'Belgium', 'เบลเยียม', 50.8503, 4.3517],
  ['Berlin', 'เบอร์ลิน', 'Germany', 'เยอรมนี', 52.52, 13.405],
  ['Munich', 'มิวนิก', 'Germany', 'เยอรมนี', 48.1351, 11.582],
  ['Frankfurt', 'แฟรงก์เฟิร์ต', 'Germany', 'เยอรมนี', 50.1109, 8.6821],
  ['Zurich', 'ซูริก', 'Switzerland', 'สวิตเซอร์แลนด์', 47.3769, 8.5417],
  ['Geneva', 'เจนีวา', 'Switzerland', 'สวิตเซอร์แลนด์', 46.2044, 6.1432],
  ['Interlaken', 'อินเทอร์ลาเคิน', 'Switzerland', 'สวิตเซอร์แลนด์', 46.6863, 7.8632],
  ['Vienna', 'เวียนนา', 'Austria', 'ออสเตรีย', 48.2082, 16.3738],
  ['Prague', 'ปราก', 'Czechia', 'เช็กเกีย', 50.0755, 14.4378],
  ['Budapest', 'บูดาเปสต์', 'Hungary', 'ฮังการี', 47.4979, 19.0402],
  ['Rome', 'โรม', 'Italy', 'อิตาลี', 41.9028, 12.4964],
  ['Milan', 'มิลาน', 'Italy', 'อิตาลี', 45.4642, 9.19],
  ['Venice', 'เวนิส', 'Italy', 'อิตาลี', 45.4408, 12.3155],
  ['Florence', 'ฟลอเรนซ์', 'Italy', 'อิตาลี', 43.7696, 11.2558],
  ['Madrid', 'มาดริด', 'Spain', 'สเปน', 40.4168, -3.7038],
  ['Barcelona', 'บาร์เซโลนา', 'Spain', 'สเปน', 41.3874, 2.1686],
  ['Lisbon', 'ลิสบอน', 'Portugal', 'โปรตุเกส', 38.7223, -9.1393],
  ['Athens', 'เอเธนส์', 'Greece', 'กรีซ', 37.9838, 23.7275],
  ['Stockholm', 'สตอกโฮล์ม', 'Sweden', 'สวีเดน', 59.3293, 18.0686],
  ['Copenhagen', 'โคเปนเฮเกน', 'Denmark', 'เดนมาร์ก', 55.6761, 12.5683],
  ['Oslo', 'ออสโล', 'Norway', 'นอร์เวย์', 59.9139, 10.7522],
  ['Helsinki', 'เฮลซิงกิ', 'Finland', 'ฟินแลนด์', 60.1699, 24.9384],
  ['Reykjavik', 'เรคยาวิก', 'Iceland', 'ไอซ์แลนด์', 64.1466, -21.9426],
  ['Dublin', 'ดับลิน', 'Ireland', 'ไอร์แลนด์', 53.3498, -6.2603],
  ['Warsaw', 'วอร์ซอ', 'Poland', 'โปแลนด์', 52.2297, 21.0122],

  // Oceania
  ['Sydney', 'ซิดนีย์', 'Australia', 'ออสเตรเลีย', -33.8688, 151.2093],
  ['Melbourne', 'เมลเบิร์น', 'Australia', 'ออสเตรเลีย', -37.8136, 144.9631],
  ['Brisbane', 'บริสเบน', 'Australia', 'ออสเตรเลีย', -27.4698, 153.0251],
  ['Perth', 'เพิร์ท', 'Australia', 'ออสเตรเลีย', -31.9505, 115.8605],
  ['Auckland', 'โอ๊คแลนด์', 'New Zealand', 'นิวซีแลนด์', -36.8485, 174.7633],
  ['Queenstown', 'ควีนส์ทาวน์', 'New Zealand', 'นิวซีแลนด์', -45.0312, 168.6626],

  // Americas
  ['New York', 'นิวยอร์ก', 'USA', 'สหรัฐอเมริกา', 40.7128, -74.006],
  ['Los Angeles', 'ลอสแอนเจลิส', 'USA', 'สหรัฐอเมริกา', 34.0522, -118.2437],
  ['San Francisco', 'ซานฟรานซิสโก', 'USA', 'สหรัฐอเมริกา', 37.7749, -122.4194],
  ['Seattle', 'ซีแอตเทิล', 'USA', 'สหรัฐอเมริกา', 47.6062, -122.3321],
  ['Chicago', 'ชิคาโก', 'USA', 'สหรัฐอเมริกา', 41.8781, -87.6298],
  ['Boston', 'บอสตัน', 'USA', 'สหรัฐอเมริกา', 42.3601, -71.0589],
  ['Washington, D.C.', 'วอชิงตัน ดี.ซี.', 'USA', 'สหรัฐอเมริกา', 38.9072, -77.0369],
  ['Miami', 'ไมอามี', 'USA', 'สหรัฐอเมริกา', 25.7617, -80.1918],
  ['Las Vegas', 'ลาสเวกัส', 'USA', 'สหรัฐอเมริกา', 36.1699, -115.1398],
  ['Honolulu', 'โฮโนลูลู', 'USA', 'สหรัฐอเมริกา', 21.3069, -157.8583],
  ['Austin', 'ออสติน', 'USA', 'สหรัฐอเมริกา', 30.2672, -97.7431],
  ['Vancouver', 'แวนคูเวอร์', 'Canada', 'แคนาดา', 49.2827, -123.1207],
  ['Toronto', 'โตรอนโต', 'Canada', 'แคนาดา', 43.6532, -79.3832],
  ['Montreal', 'มอนทรีออล', 'Canada', 'แคนาดา', 45.5017, -73.5673],
  ['Mexico City', 'เม็กซิโกซิตี', 'Mexico', 'เม็กซิโก', 19.4326, -99.1332],
  ['Sao Paulo', 'เซาเปาโล', 'Brazil', 'บราซิล', -23.5505, -46.6333],
  ['Rio de Janeiro', 'รีโอเดจาเนโร', 'Brazil', 'บราซิล', -22.9068, -43.1729],
  ['Buenos Aires', 'บัวโนสไอเรส', 'Argentina', 'อาร์เจนตินา', -34.6037, -58.3816],
];

const COUNTRY_FLAGS: Record<string, string> = {
  Thailand: '🇹🇭',
  Taiwan: '🇹🇼',
  Japan: '🇯🇵',
  'South Korea': '🇰🇷',
  'Hong Kong': '🇭🇰',
  Macau: '🇲🇴',
  China: '🇨🇳',
  Singapore: '🇸🇬',
  Malaysia: '🇲🇾',
  Vietnam: '🇻🇳',
  Laos: '🇱🇦',
  Cambodia: '🇰🇭',
  Myanmar: '🇲🇲',
  Indonesia: '🇮🇩',
  Philippines: '🇵🇭',
  India: '🇮🇳',
  Nepal: '🇳🇵',
  'Sri Lanka': '🇱🇰',
  UAE: '🇦🇪',
  Qatar: '🇶🇦',
  Turkey: '🇹🇷',
  Egypt: '🇪🇬',
  'United Kingdom': '🇬🇧',
  France: '🇫🇷',
  Netherlands: '🇳🇱',
  Belgium: '🇧🇪',
  Germany: '🇩🇪',
  Switzerland: '🇨🇭',
  Austria: '🇦🇹',
  Czechia: '🇨🇿',
  Hungary: '🇭🇺',
  Italy: '🇮🇹',
  Spain: '🇪🇸',
  Portugal: '🇵🇹',
  Greece: '🇬🇷',
  Sweden: '🇸🇪',
  Denmark: '🇩🇰',
  Norway: '🇳🇴',
  Finland: '🇫🇮',
  Iceland: '🇮🇸',
  Ireland: '🇮🇪',
  Poland: '🇵🇱',
  Australia: '🇦🇺',
  'New Zealand': '🇳🇿',
  USA: '🇺🇸',
  Canada: '🇨🇦',
  Mexico: '🇲🇽',
  Brazil: '🇧🇷',
  Argentina: '🇦🇷',
};

export interface CityLookup {
  city: string;
  country: string;
  countryEn: string;
  flag: string;
  label: string;
  distanceKm: number;
}

// Major international metro hubs receive a gentle proximity preference so airports
// (e.g. Suvarnabhumi -> Bangkok, Kansai -> Osaka, Taoyuan -> Taipei, Narita -> Tokyo)
// display the iconic destination city rather than an airport suburb.
const MAJOR_METRO_HUBS = new Set([
  'Bangkok',
  'Chiang Mai',
  'Phuket',
  'Taipei',
  'Tokyo',
  'Osaka',
  'Seoul',
  'Hong Kong',
  'Singapore',
  'Kuala Lumpur',
  'Hanoi',
  'Ho Chi Minh City',
  'Jakarta',
  'Manila',
  'Shanghai',
  'Beijing',
  'Guangzhou',
  'Dubai',
  'London',
  'Paris',
  'New York',
  'Los Angeles',
  'San Francisco',
  'Sydney',
  'Melbourne',
]);

/**
 * Finds the nearest known city within maxDistanceKm (default 140 km) completely offline.
 */
export function lookupNearestCity(
  lat: number,
  lng: number,
  lang: Lang,
  maxDistanceKm = 140,
): CityLookup | null {
  let best: CityTuple | null = null;
  let bestScore = Infinity;
  let bestRealDist = Infinity;

  for (let i = 0; i < CITIES.length; i++) {
    const c = CITIES[i];
    // Fast bounding-box reject before haversine
    if (Math.abs(c[4] - lat) > 2.2 || Math.abs(c[5] - lng) > 2.8) continue;
    const d = haversineKm({ lat, lng }, { lat: c[4], lng: c[5] });
    const hubBonus = MAJOR_METRO_HUBS.has(c[0]) && d <= 55 ? 24 : 0;
    const score = Math.max(0, d - hubBonus);
    if (score < bestScore) {
      bestScore = score;
      bestRealDist = d;
      best = c;
    }
  }

  if (!best || bestRealDist > maxDistanceKm) return null;

  const city = lang === 'th' ? best[1] : best[0];
  const country = lang === 'th' ? best[3] : best[2];
  const flag = COUNTRY_FLAGS[best[2]] ?? '📍';
  return {
    city,
    country,
    countryEn: best[2],
    flag,
    label: city === country ? city : `${city}, ${country}`,
    distanceKm: bestRealDist,
  };
}

/**
 * Finds the nearest country name within maxDistanceKm (default 420 km) completely offline.
 */
export function lookupCountryName(
  lat: number,
  lng: number,
  lang: Lang,
  maxDistanceKm = 420,
): string | null {
  let best: CityTuple | null = null;
  let bestDist = Infinity;

  for (let i = 0; i < CITIES.length; i++) {
    const c = CITIES[i];
    if (Math.abs(c[4] - lat) > 5.0 || Math.abs(c[5] - lng) > 5.5) continue;
    const d = haversineKm({ lat, lng }, { lat: c[4], lng: c[5] });
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }

  if (!best || bestDist > maxDistanceKm) return null;
  return lang === 'th' ? best[3] : best[2];
}

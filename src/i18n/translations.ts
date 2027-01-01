import type { Lang, TransportMode } from '../data/types';

export interface Translations {
  appName: string;
  tagline: string;
  privacyBadge: string;
  dropzoneTitle: string;
  dropzoneSub: string;
  chooseFile: string;
  tryDemo: string;
  changeFile: string;
  parsingFile: string;
  parseError: string;
  pointsUnit: string;
  kmUnit: string;
  longTripsUnit: string;
  daysUnit: string;
  // Dates
  videoDates: string;
  allData: string;
  customDates: string;
  startDate: string;
  endDate: string;
  yearRecap: string;
  tripHighlights: string;
  topMonth: string;
  oneDay: string;
  aboutPrefix: string;
  // Styles
  mapModeLabel: string;
  mapMode2d: string;
  mapMode3d: string;
  filmStyles: string;
  styleHint: string;
  styleVoyager: string;
  styleVoyagerDesc: string;
  styleClassic: string;
  styleClassicDesc: string;
  styleGold: string;
  styleGoldDesc: string;
  styleMidnight: string;
  styleMidnightDesc: string;
  styleBloom: string;
  styleBloomDesc: string;
  // Fine-tune
  fineTune: string;
  trailColorLabel: string;
  trailByTrip: string;
  trailByMode: string;
  trailByTheme: string;
  lineStyleLabel: string;
  lineStyleLight: string;
  lineStyleNormal: string;
  shuffleColors: string;
  markerLabel: string;
  markerPlaneCar: string;
  markerPlaneCarTrain: string;
  markerTransport: string;
  markerDot: string;
  cameraLabel: string;
  cameraRegion: string;
  cameraSteady: string;
  cameraOverview: string;
  cameraDynamic: string;
  tripFilterLabel: string;
  allMovement: string;
  longTripsOnly: string;
  showPlaceNames: string;
  // Title & Ratio
  titleLabel: string;
  titlePlaceholder: string;
  addHandle: string;
  handlePlaceholder: string;
  aspectRatio: string;
  duration: string;
  autoDuration: string;
  durationNote: (pickSec: number, totalSec: number) => string;
  // Music & Quality
  musicLabel: string;
  musicOptional: string;
  noFileChosen: string;
  chooseAudio: string;
  removeAudio: string;
  exportQuality: string;
  // Privacy
  hideMostVisited: string;
  hiddenRadius: string;
  privacyExplain: string;
  hideDates: string;
  // Map privacy note
  mapPrivacyNote: string;
  // Actions & Preview
  preview: string;
  pause: string;
  replay: string;
  createVideo: string;
  cancelExport: string;
  exportingVideo: string;
  encodingAudio: string;
  finalizingVideo: string;
  exportComplete: string;
  exportCompleteMobile: string;
  exportCompleteInApp: string;
  downloadAgain: string;
  saveShareVideo: string;
  iosSaveHint: string;
  inAppBannerTitle: (appName: string) => string;
  inAppBannerIosBody: string;
  inAppBannerAndroidBody: string;
  openInBrowser: string;
  copyLink: string;
  linkCopied: string;
  shareFailedHint: string;
  previewPlaceholderTitle: string;
  previewPlaceholderSub: string;
  // Ending card
  wrappedPlaces: string;
  wrappedFlights: string;
  wrappedTrips: string;
  wrappedCountries: string;
  wrappedKm: string;
  endingSubtitle: string;
  endingDistance: string;
  endingAroundEarth: (pct: number) => string;
  endingDaysTraveling: string;
  endingOfDays: (spanDays: number) => string;
  endingPlaces: string;
  endingCountries: string;
  endingMoreCountries: (n: number) => string;
  endingLongestHop: string;
  endingFarthestFromStart: string;
  endingBiggestDay: string;
  endingTrips: string;
  endingDays: string;
  // Transport modes
  modes: Record<TransportMode, string>;
  // Footer
  footerCredit: string;
  // Empty state
  noDataInRange: string;
  // Trip photos
  tripPhotosTitle: string;
  tripPhotosOptional: string;
  tripPhotosHint: string;
  tripPhotosNeedsFile: string;
  tripPhotosEmpty: string;
  tripPhotosTripSuffix: string;
  tripPhotosAdd: string;
  tripPhotosAttachedCount: (count: number) => string;
  tripPhotosDayCount: (days: number) => string;
  tripPhotosDurationNote: (motionSec: number, photoSec: number, totalSec: number) => string;
  // Export Guide Modal
  exportGuideBtn: string;
  exportGuideLink: string;
  exportGuideTitle: string;
  exportGuideIntro: string;
  exportGuideAndroidTitle: string;
  exportGuideAndroidSteps: string[];
  exportGuideIosTitle: string;
  exportGuideIosSteps: string[];
  exportGuideLegacyTitle: string;
  exportGuideLegacyNote: string;
  exportGuideTip: string;
  closeLabel: string;
}

const en: Translations = {
  appName: 'Timeline Visualizer',
  tagline: 'Travel video from Google Timeline',
  privacyBadge: '100% On-Device · Never uploaded',
  dropzoneTitle: 'Drop your Google Timeline JSON here',
  dropzoneSub: 'Supports Timeline.json (Android/iOS export) and legacy Records.json',
  chooseFile: 'Choose Timeline.json',
  tryDemo: 'Try demo trip',
  changeFile: 'Change',
  parsingFile: 'Reading timeline data…',
  parseError: 'Could not read this JSON file. Please export Timeline.json from Google Maps on your phone.',
  pointsUnit: 'points',
  kmUnit: 'km',
  longTripsUnit: 'long trips',
  daysUnit: 'days',
  videoDates: 'Video dates',
  allData: 'All data',
  customDates: 'Custom dates',
  startDate: 'Start',
  endDate: 'End',
  yearRecap: 'recap',
  tripHighlights: 'Trip highlights',
  topMonth: 'Top month',
  oneDay: 'One day',
  aboutPrefix: 'about',
  mapModeLabel: 'Map view',
  mapMode2d: '2D Color Map',
  mapMode3d: '3D Earth Globe',
  filmStyles: 'Film styles',
  styleHint: 'Colorized maps unlocked for free. Mode-colored trails & vehicle pins stay with you.',
  styleVoyager: 'Voyager',
  styleVoyagerDesc: 'Vibrant color map',
  styleClassic: 'Classic',
  styleClassicDesc: 'Crisp atlas tones',
  styleGold: 'Year in Review',
  styleGoldDesc: 'Warm amber & gold',
  styleMidnight: 'Midnight',
  styleMidnightDesc: 'Deep indigo & neon',
  styleBloom: 'Bloom',
  styleBloomDesc: 'Soft pastel rose',
  fineTune: 'Fine-tune style',
  trailColorLabel: 'Trail colors',
  trailByTrip: 'Same color per trip',
  trailByMode: 'Color by vehicle mode',
  trailByTheme: 'Theme accent color',
  lineStyleLabel: 'Line style',
  lineStyleLight: 'Light line',
  lineStyleNormal: 'Normal line',
  shuffleColors: 'Shuffle colors',
  markerLabel: 'Character pin',
  markerPlaneCar: 'Plane & Car',
  markerPlaneCarTrain: 'Plane, Car & Train',
  markerTransport: 'All vehicles',
  markerDot: 'Minimal pin',
  cameraLabel: 'Camera motion',
  cameraRegion: 'Region focus (fixed)',
  cameraSteady: 'Steady follow',
  cameraOverview: 'Fixed overview',
  cameraDynamic: 'Closer follow',
  tripFilterLabel: 'Movement filter',
  allMovement: 'All trips & commutes',
  longTripsOnly: 'Long trips only (>15 km)',
  showPlaceNames: 'Show offline city & country overlay',
  titleLabel: 'Title',
  titlePlaceholder: 'My 2026 Journey',
  addHandle: '+ Add @handle',
  handlePlaceholder: '@yourhandle',
  aspectRatio: 'Aspect ratio',
  duration: 'Duration',
  autoDuration: 'Auto',
  durationNote: (pickSec, totalSec) =>
    `Final video ≈ ${totalSec.toFixed(1)} s (${pickSec} s + 2.0 s summary poster)`,
  musicLabel: 'Background music',
  musicOptional: 'Optional',
  noFileChosen: 'No file chosen',
  chooseAudio: 'Choose audio',
  removeAudio: 'Remove',
  exportQuality: 'Export quality',
  hideMostVisited: 'Hide the area around my most-visited places',
  hiddenRadius: 'Hidden radius',
  privacyExplain:
    'Your two most-visited places (usually home and work) are hidden: nearby points are pushed to the edge of a slightly shifted circle so the exact spot cannot be traced. Processed on your device only.',
  hideDates: 'Hide dates',
  mapPrivacyNote:
    'Map tiles load from free OpenFreeMap (OpenStreetMap) servers — no API key required. Your Timeline file never leaves this device.',
  preview: 'Preview',
  pause: 'Pause',
  replay: 'Replay',
  createVideo: 'Create video',
  cancelExport: 'Cancel',
  exportingVideo: 'Rendering video frames…',
  encodingAudio: 'Mixing optional audio track…',
  finalizingVideo: 'Finalizing video file…',
  exportComplete: 'Video ready! Download started.',
  exportCompleteMobile: 'Video ready! Tap below to save.',
  exportCompleteInApp: 'Video ready! In-app browsers block file downloads — open in Safari/Chrome to save.',
  downloadAgain: 'Download video',
  saveShareVideo: 'Save / Share video',
  iosSaveHint: 'On iPhone/iPad, tap “Save / Share video” → “Save Video” to save directly to Photos.',
  inAppBannerTitle: (app) => `Opened inside ${app} — video downloads are blocked here`,
  inAppBannerIosBody: 'Tap ••• in the top-right corner → Open in Safari (or copy the link and paste it in Safari) so you can save your video.',
  inAppBannerAndroidBody: 'In-app browsers on Android cannot save generated videos. Tap “Open in Browser” below (or tap ⋮ → Open in Chrome).',
  openInBrowser: 'Open in Browser',
  copyLink: 'Copy link',
  linkCopied: 'Link copied!',
  shareFailedHint: 'Could not open the Save dialog in this browser. Please open this page in Safari or Chrome.',
  previewPlaceholderTitle: 'Upload Timeline.json to preview',
  previewPlaceholderSub:
    'Generate a colorized 9:16 travel video with plane, car, train & walking animations right in your browser.',
  wrappedPlaces: 'Places',
  wrappedFlights: 'Flights',
  wrappedTrips: 'Trips',
  wrappedCountries: 'Countries',
  wrappedKm: 'KM',
  endingSubtitle: 'Journey Summary',
  endingDistance: 'DISTANCE',
  endingAroundEarth: (pct) => `≈ ${pct}% around the Earth`,
  endingDaysTraveling: 'DAYS TRAVELING',
  endingOfDays: (span) => `of ${span} days`,
  endingPlaces: 'PLACES (APPROX.)',
  endingCountries: 'COUNTRIES (APPROX.)',
  endingMoreCountries: (n) => `+${n} more`,
  endingLongestHop: 'LONGEST HOP',
  endingFarthestFromStart: 'FARTHEST FROM START',
  endingBiggestDay: 'Biggest day',
  endingTrips: 'Trips Tracked',
  endingDays: 'Active Days',
  modes: {
    flying: 'Flight',
    car: 'Car',
    motorcycle: 'Motorcycle',
    bus: 'Bus',
    train: 'Train',
    subway: 'Subway',
    ferry: 'Ferry',
    cycling: 'Cycling',
    walking: 'Walking',
    unknown: 'Travel',
  },
  footerCredit: 'Map data © OpenStreetMap contributors · OpenFreeMap · 100% client-side',
  noDataInRange: 'No movement points found in the selected date range.',
  tripPhotosTitle: 'Trip highlight photos',
  tripPhotosOptional: 'Optional',
  tripPhotosHint:
    'Suggested trips from your selected dates. Attached photos appear still at the bottom of the screen while your trip keeps moving above.',
  tripPhotosNeedsFile:
    'Upload Timeline.json (or click Try demo trip above) to generate suggested highlight trip slots here.',
  tripPhotosEmpty: 'No away trips detected in this date range to attach photos to.',
  tripPhotosTripSuffix: 'trip',
  tripPhotosAdd: '+ Add photo',
  tripPhotosAttachedCount: (n) => (n === 1 ? '1 photo' : `${n} photos`),
  tripPhotosDayCount: (d) => (d === 1 ? '1 day' : `${d} days`),
  tripPhotosDurationNote: (motionSec, photoSec, totalSec) =>
    `Final video ≈ ${totalSec.toFixed(1)} s (${motionSec} s travel + ${photoSec.toFixed(1)} s photos + 2.0 s summary)`,
  exportGuideBtn: 'Export guide',
  exportGuideLink: 'How do I get Timeline.json?',
  exportGuideTitle: 'How to Export Timeline.json from Google Maps',
  exportGuideIntro:
    'Google stores Timeline data directly on your phone for privacy. Export the JSON file on your device, then transfer it to your computer (AirDrop, USB, Google Drive, or email).',
  exportGuideAndroidTitle: 'Android (Timeline.json)',
  exportGuideAndroidSteps: [
    'Open your phone\'s Settings app.',
    'Go to Location → Location services → Timeline (or Google Location History).',
    'Tap Export Timeline data.',
    'Tap Continue, pick a folder (e.g. Downloads), and tap Save to create Timeline.json.',
  ],
  exportGuideIosTitle: 'iPhone / iPad (Timeline.json or location-history.json)',
  exportGuideIosSteps: [
    'Open the Google Maps app and tap your Profile picture in the top-right corner.',
    'Tap Settings → Location & Privacy (or Personal content).',
    'Scroll down and tap Export Timeline data.',
    'Tap Save to Files to export Timeline.json or location-history.json (both supported here).',
  ],
  exportGuideLegacyTitle: 'Older Google Takeout (Records.json)',
  exportGuideLegacyNote:
    'If you previously exported Location History via Google Takeout, you can upload Records.json directly as well.',
  exportGuideTip:
    'Your file is processed 100% inside your browser and is never uploaded to any server.',
  closeLabel: 'Close',
};

const th: Translations = {
  appName: 'Timeline Visualizer',
  tagline: 'สร้างวิดีโอการเดินทางจาก Google Timeline',
  privacyBadge: 'ประมวลผลบนเครื่อง 100% · ไม่ส่งไฟล์ออกนอกเครื่อง',
  dropzoneTitle: 'ลากไฟล์ Google Timeline (.json) มาวางที่นี่',
  dropzoneSub: 'รองรับ Timeline.json (จากมือถือ Android/iOS) และ Records.json รุ่นเก่า',
  chooseFile: 'เลือกไฟล์ Timeline.json',
  tryDemo: 'ลองใช้ข้อมูลตัวอย่าง',
  changeFile: 'เปลี่ยนไฟล์',
  parsingFile: 'กำลังอ่านข้อมูลไทม์ไลน์…',
  parseError: 'ไม่สามารถอ่านไฟล์ JSON นี้ได้ กรุณาใช้ไฟล์ Timeline.json ที่ส่งออกจาก Google Maps',
  pointsUnit: 'จุด',
  kmUnit: 'กม.',
  longTripsUnit: 'ทริปทางไกล',
  daysUnit: 'วัน',
  videoDates: 'ช่วงวันที่ของวิดีโอ',
  allData: 'ข้อมูลทั้งหมด',
  customDates: 'กำหนดเอง',
  startDate: 'เริ่มต้น',
  endDate: 'สิ้นสุด',
  yearRecap: 'สรุปทั้งปี',
  tripHighlights: 'ทริปไฮไลต์',
  topMonth: 'เดือนที่เดินทางมากสุด',
  oneDay: 'วันเดียวไกลสุด',
  aboutPrefix: 'ประมาณ',
  mapModeLabel: 'รูปแบบแผนที่',
  mapMode2d: 'แผนที่ 2 มิติ',
  mapMode3d: 'ลูกโลก 3 มิติ',
  filmStyles: 'สไตล์แผนที่และสีวิดีโอ',
  styleHint: 'แผนที่สีสันสดใสครบทุกสไตล์ พร้อมไอคอนยานพาหนะและเส้นทางแยกสีฟรีทั้งหมด',
  styleVoyager: 'Voyager',
  styleVoyagerDesc: 'แผนที่สีสันสดใส',
  styleClassic: 'Classic',
  styleClassicDesc: 'โทนแผนที่คลาสสิก',
  styleGold: 'Year in Review',
  styleGoldDesc: 'โทนทองอบอุ่น',
  styleMidnight: 'Midnight',
  styleMidnightDesc: 'โทนกลางคืนนีออน',
  styleBloom: 'Bloom',
  styleBloomDesc: 'โทนพาสเทลอ่อนหวาน',
  fineTune: 'ปรับแต่งรายละเอียด',
  trailColorLabel: 'สีของเส้นทาง',
  trailByTrip: 'สีเดียวกันทั้งทริป',
  trailByMode: 'แยกสีตามประเภทยานพาหนะ',
  trailByTheme: 'ใช้สีหลักของสไตล์',
  lineStyleLabel: 'รูปแบบเส้นทาง',
  lineStyleLight: 'เส้นเรืองแสง',
  lineStyleNormal: 'เส้นปกติ',
  shuffleColors: 'สุ่มสีใหม่',
  markerLabel: 'ไอคอนตัวละคร / หมุด',
  markerPlaneCar: 'เครื่องบิน + รถยนต์',
  markerPlaneCarTrain: 'เครื่องบิน + รถยนต์ + รถไฟ',
  markerTransport: 'ยานพาหนะทุกประเภท',
  markerDot: 'หมุดเรืองแสงมินิมอล',
  cameraLabel: 'มุมกล้อง',
  cameraRegion: 'โฟกัสทีละภูมิภาค (นิ่งชัด)',
  cameraSteady: 'ติดตามแบบนุ่มนวล',
  cameraOverview: 'มุมกว้างนิ่ง (ทั้งทริป)',
  cameraDynamic: 'ติดตามระยะใกล้',
  tripFilterLabel: 'กรองการเดินทาง',
  allMovement: 'แสดงทุกการเดินทาง',
  longTripsOnly: 'เฉพาะทริปทางไกล (>15 กม.)',
  showPlaceNames: 'แสดงชื่อเมืองและประเทศ (ออฟไลน์บนเครื่อง)',
  titleLabel: 'ชื่อเรื่องวิดีโอ',
  titlePlaceholder: 'การเดินทางปี 2026 ของฉัน',
  addHandle: '+ เพิ่ม @ชื่อบัญชี',
  handlePlaceholder: '@yourhandle',
  aspectRatio: 'สัดส่วนวิดีโอ',
  duration: 'ความยาววิดีโอ',
  autoDuration: 'อัตโนมัติ',
  durationNote: (pickSec, totalSec) =>
    `ความยาวสุทธิ ≈ ${totalSec.toFixed(1)} วินาที (${pickSec} วิ + โปสเตอร์สรุปท้าย 2.0 วิ)`,
  musicLabel: 'เพลงประกอบ',
  musicOptional: 'ไม่บังคับ',
  noFileChosen: 'ยังไม่ได้เลือกไฟล์',
  chooseAudio: 'เลือกไฟล์เพลง',
  removeAudio: 'ลบเพลง',
  exportQuality: 'คุณภาพไฟล์ส่งออก',
  hideMostVisited: 'ซ่อนบริเวณสถานที่ที่ไปบ่อยที่สุด (บ้าน/ที่ทำงาน)',
  hiddenRadius: 'รัศมีที่ซ่อน',
  privacyExplain:
    'ระบบจะตรวจจับสถานที่ที่ไปบ่อยที่สุด 2 แห่งบนเครื่องของคุณ และขยับจุดใกล้เคียงออกไปยังขอบวงกลมที่เยื้องศูนย์เล็กน้อย เพื่อไม่ให้ย้อนรอยตำแหน่งจริงได้',
  hideDates: 'ซ่อนวันที่ในวิดีโอ',
  mapPrivacyNote:
    'แผนที่โหลดจากเซิร์ฟเวอร์ OpenFreeMap (OpenStreetMap) ฟรีโดยไม่ต้องใช้ API key ไฟล์ไทม์ไลน์ของคุณไม่เคยถูกอัปโหลดออกจากเครื่อง',
  preview: 'ดูตัวอย่าง',
  pause: 'หยุดชั่วคราว',
  replay: 'เล่นซ้ำ',
  createVideo: 'สร้างวิดีโอ',
  cancelExport: 'ยกเลิก',
  exportingVideo: 'กำลังเรนเดอร์เฟรมวิดีโอ…',
  encodingAudio: 'กำลังรวมเสียงเพลงประกอบ…',
  finalizingVideo: 'กำลังบันทึกไฟล์วิดีโอ…',
  exportComplete: 'สร้างวิดีโอเสร็จแล้ว! กำลังดาวน์โหลด',
  exportCompleteMobile: 'สร้างวิดีโอเสร็จแล้ว! แตะปุ่มด้านล่างเพื่อบันทึก',
  exportCompleteInApp: 'สร้างวิดีโอเสร็จแล้ว! เบราว์เซอร์ในแอปบล็อกการดาวน์โหลด กรุณาเปิดใน Safari/Chrome เพื่อบันทึก',
  downloadAgain: 'ดาวน์โหลดอีกครั้ง',
  saveShareVideo: 'บันทึก / แชร์วิดีโอ',
  iosSaveHint: 'บน iPhone/iPad แตะ “บันทึก / แชร์วิดีโอ” → “บันทึกวิดีโอ” เพื่อเซฟลงแอป Photos โดยตรง',
  inAppBannerTitle: (app) => `กำลังเปิดใน ${app} — เบราว์เซอร์ในแอปนี้บล็อกการดาวน์โหลดวิดีโอ`,
  inAppBannerIosBody: 'แตะปุ่ม ••• มุมขวาบน → เปิดในเบราว์เซอร์ (Safari) หรือคัดลอกลิงก์ไปเปิดใน Safari เพื่อดาวน์โหลดวิดีโอได้ตามปกติ',
  inAppBannerAndroidBody: 'เบราว์เซอร์ในแอปบน Android ไม่สามารถดาวน์โหลดวิดีโอที่สร้างบนเครื่องได้ แตะ “เปิดในเบราว์เซอร์” ด้านล่าง (หรือแตะ ⋮ → เปิดใน Chrome)',
  openInBrowser: 'เปิดในเบราว์เซอร์',
  copyLink: 'คัดลอกลิงก์',
  linkCopied: 'คัดลอกลิงก์แล้ว!',
  shareFailedHint: 'ไม่สามารถเปิดหน้าต่างบันทึกในเบราว์เซอร์นี้ได้ กรุณาเปิดลิงก์นี้ใน Safari หรือ Chrome',
  previewPlaceholderTitle: 'อัปโหลดไฟล์ Timeline.json เพื่อเริ่มต้น',
  previewPlaceholderSub:
    'สร้างวิดีโอการเดินทางแนวตั้ง 9:16 พร้อมแผนที่สีสันสดใสและไอคอนเครื่องบิน รถยนต์ รถไฟ ได้ทันทีในเบราว์เซอร์',
  wrappedPlaces: 'สถานที่',
  wrappedFlights: 'เที่ยวบิน',
  wrappedTrips: 'ทริป',
  wrappedCountries: 'ประเทศ',
  wrappedKm: 'กม.',
  endingSubtitle: 'สรุปการเดินทาง',
  endingDistance: 'ระยะทางรวม',
  endingAroundEarth: (pct) => `≈ ${pct}% รอบโลก`,
  endingDaysTraveling: 'วันที่เดินทาง',
  endingOfDays: (span) => `จากทั้งหมด ${span} วัน`,
  endingPlaces: 'สถานที่ (ประมาณ)',
  endingCountries: 'ประเทศ (ประมาณ)',
  endingMoreCountries: (n) => `+อีก ${n}`,
  endingLongestHop: 'ช่วงเดินทางไกลสุด',
  endingFarthestFromStart: 'ไกลจากจุดเริ่มต้นสุด',
  endingBiggestDay: 'วันที่ไกลสุด',
  endingTrips: 'จำนวนทริป',
  endingDays: 'จำนวนวันที่เดินทาง',
  modes: {
    flying: 'เครื่องบิน',
    car: 'รถยนต์',
    motorcycle: 'มอเตอร์ไซค์',
    bus: 'รถบัส',
    train: 'รถไฟ',
    subway: 'รถไฟฟ้า',
    ferry: 'เรือข้ามฟาก',
    cycling: 'จักรยาน',
    walking: 'เดินเท้า',
    unknown: 'เดินทาง',
  },
  footerCredit: 'ข้อมูลแผนที่ © OpenStreetMap contributors · OpenFreeMap · ประมวลผลบนเครื่อง 100%',
  noDataInRange: 'ไม่พบข้อมูลการเดินทางในช่วงวันที่ที่เลือก',
  tripPhotosTitle: 'แนบรูปภาพไฮไลต์ทริป',
  tripPhotosOptional: 'ไม่บังคับ',
  tripPhotosHint:
    'ช่วงทริปที่แนะนำจากวันที่ที่คุณเลือก รูปที่แนบจะแสดงนิ่งๆ ด้านล่างหน้าจอให้ดูได้ชัดเจน ขณะที่แผนที่และตัวละครยังคงเคลื่อนที่ด้านบน',
  tripPhotosNeedsFile:
    'อัปโหลดไฟล์ Timeline.json (หรือกดลองใช้ข้อมูลตัวอย่างด้านบน) เพื่อดูช่วงทริปที่แนะนำสำหรับแนบรูปภาพที่นี่',
  tripPhotosEmpty: 'ไม่พบทริปเดินทางไกลในช่วงวันที่นี้สำหรับแนบรูปภาพ',
  tripPhotosTripSuffix: 'ทริป',
  tripPhotosAdd: '+ เพิ่มรูปภาพ',
  tripPhotosAttachedCount: (n) => `${n} รูป`,
  tripPhotosDayCount: (d) => `${d} วัน`,
  tripPhotosDurationNote: (motionSec, photoSec, totalSec) =>
    `ความยาวสุทธิ ≈ ${totalSec.toFixed(1)} วินาที (เดินทาง ${motionSec} วิ + รูปภาพ ${photoSec.toFixed(1)} วิ + สรุปท้าย 2.0 วิ)`,
  exportGuideBtn: 'วิธีส่งออกไฟล์',
  exportGuideLink: 'วิธีดาวน์โหลดไฟล์ Timeline.json',
  exportGuideTitle: 'วิธีส่งออกไฟล์ Timeline.json จาก Google Maps',
  exportGuideIntro:
    'ปัจจุบัน Google เก็บข้อมูลไทม์ไลน์ไว้ในมือถือของคุณโดยตรงเพื่อความเป็นส่วนตัว ให้ส่งออกไฟล์ JSON จากมือถือแล้วโอนมาที่คอมพิวเตอร์ (ผ่าน AirDrop, สาย USB, Google Drive หรืออีเมล)',
  exportGuideAndroidTitle: 'Android (ไฟล์ Timeline.json)',
  exportGuideAndroidSteps: [
    'เปิดแอป การตั้งค่า (Settings) บนมือถือ',
    'ไปที่ ตำแหน่ง (Location) → บริการตำแหน่ง (Location services) → ไทม์ไลน์ (Timeline)',
    'แตะ ส่งออกข้อมูลไทม์ไลน์ (Export Timeline data)',
    'แตะ ดำเนินการต่อ เลือกโฟลเดอร์ (เช่น Downloads) แล้วกด บันทึก เพื่อสร้างไฟล์ Timeline.json',
  ],
  exportGuideIosTitle: 'iPhone / iPad (ไฟล์ Timeline.json หรือ location-history.json)',
  exportGuideIosSteps: [
    'เปิดแอป Google Maps แล้วแตะรูปโปรไฟล์มุมขวาบน',
    'ไปที่ การตั้งค่า (Settings) → ตำแหน่งและความเป็นส่วนตัว (Location & Privacy หรือ Personal content)',
    'เลื่อนลงแล้วแตะ ส่งออกข้อมูลไทม์ไลน์ (Export Timeline data)',
    'เลือก บันทึกไปยังแอปไฟล์ (Save to Files) จะได้ไฟล์ Timeline.json หรือ location-history.json (รองรับทั้งคู่)',
  ],
  exportGuideLegacyTitle: 'ไฟล์รุ่นเก่าจาก Google Takeout (Records.json)',
  exportGuideLegacyNote:
    'หากคุณมีไฟล์ Records.json ที่เคยส่งออกจาก Google Takeout ไว้ก่อนหน้านี้ สามารถอัปโหลดใช้งานได้เช่นกัน',
  exportGuideTip:
    'ไฟล์ของคุณจะถูกประมวลผลในเบราว์เซอร์บนเครื่อง 100% ไม่มีการส่งไฟล์ออกไปยังเซิร์ฟเวอร์ใดๆ',
  closeLabel: 'ปิด',
};

export const TRANSLATIONS: Record<Lang, Translations> = { en, th };

export function formatShortDate(ms: number, lang: Lang): string {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(ms));
}

export function formatMonthDay(ms: number, lang: Lang): string {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
  }).format(new Date(ms));
}

export function formatMonthYear(year: number, monthIndex: number, lang: Lang): string {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, monthIndex, 1));
}

export function formatNumber(n: number, lang: Lang): string {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  return new Intl.NumberFormat(locale).format(Math.round(n));
}

export function toDateInputValue(ms: number): string {
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

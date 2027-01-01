import { deviceData } from './deviceData'
import { useLayoutEffect, useSyncExternalStore } from 'react'
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core'
import { openDB } from 'idb'

export const defaults = {
  theme: 'System',
  accent: 'Black',
  language: 'en',
  featured: true,
  activity: true,
  shelf: true,
  homeCollection: 'All',
  tracking: true,
  online: true,
  updates: true,
  guide: true,
  reminder: false,
  time: '20:00',
  font: ''
}
export type Preferences = typeof defaults
const key = 'interleaf.preferences.v1'
let current = { ...defaults }
export function loadPreferences() {
  try {
    current = { ...defaults, ...JSON.parse(deviceData.getItem(key) || '{}') }
    if (current.accent === 'Forest') current.accent = 'Black'
  } catch {
    /* Invalid preferences should not block access to the library. */
  }
}
const listeners = new Set<() => void>()
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export const prefs = () => current
export function change(patch: Partial<Preferences>) {
  const next = { ...current, ...patch }
  deviceData.setItem(key, JSON.stringify(next))
  current = next
  listeners.forEach((fn) => fn())
}
export function usePreferences() {
  const p = useSyncExternalStore(subscribe, prefs)
  useLayoutEffect(() => {
    const root = document.documentElement
    const media = matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      const dark = p.theme === 'Dark' || (p.theme === 'System' && media.matches)
      root.dataset.mode = dark ? 'dark' : 'light'
      root.dataset.accent = p.accent
      root.lang = p.language
      root.dir = p.language === 'ar' ? 'rtl' : 'ltr'
      if (Capacitor.isNativePlatform())
        void SystemBars.setStyle({
          style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light
        }).catch(() => {})
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [p.theme, p.accent, p.language])
  return p
}
const fonts = () =>
  openDB('interleaf-fonts', 1, {
    upgrade(db) {
      db.createObjectStore('reader')
    }
  })
export async function getFont(): Promise<File | undefined> {
  return (await fonts()).get('reader', 'custom')
}
export async function setFont(file?: File) {
  if (file) {
    if (file.size > 8 * 1024 * 1024 || !/[.](woff2?|otf|ttf)$/i.test(file.name)) throw Error()
    await new FontFace('UserFont', await file.arrayBuffer()).load()
    await (await fonts()).put('reader', file, 'custom')
    deviceData.setItem('family', 'UserFont')
  } else {
    await (await fonts()).delete('reader', 'custom')
    if (deviceData.getItem('family') === 'UserFont') deviceData.removeItem('family')
  }
  change({ font: file?.name || '' })
}
export function t(en: string, ar?: string) {
  return current.language === 'ar' ? ar || arabic[en] || en : en
}
const arabic: Record<string, string> = {
  Home: 'الرئيسية',
  'Library actions': 'إجراءات المكتبة',
  Shelves: 'الرفوف',
  'Choose shelf': 'اختر رفًا',
  'Manage shelf': 'إدارة الرف',
  'Book actions': 'إجراءات الكتاب',
  'Move to shelf': 'نقل إلى رف',
  'Select books': 'تحديد الكتب',
  'New shelf': 'رف جديد',
  'No shelf': 'بلا رف',
  'Rename shelf': 'تغيير اسم الرف',
  'Merge shelves': 'دمج الرفوف',
  'Delete shelf': 'حذف الرف',
  'Choose book': 'اختر كتابًا',
  'Sort and filter': 'الترتيب والتصفية',
  'Add to library': 'إضافة إلى المكتبة',
  'Discard changes?': 'هل تريد تجاهل التغييرات؟',
  Library: 'المكتبة',
  Discover: 'استكشف',
  Journal: 'اليوميات',
  Import: 'استيراد',
  Settings: 'الإعدادات',
  'View all': 'عرض الكل',
  'On your shelf': 'على رفك',
  'My library': 'مكتبتي',
  'Reading journal': 'يوميات القراءة',
  'Start reading': 'ابدأ القراءة',
  Resume: 'متابعة',
  'FEATURED READ': 'قراءة مختارة',
  'CONTINUE READING': 'تابع القراءة',
  'SHORT READ': 'قصة قصيرة',
  'Today’s reading': 'قراءة اليوم',
  'Last seven days': 'آخر سبعة أيام',
  'Daily goal': 'الهدف اليومي',
  minutes: 'دقيقة',
  All: 'الكل',
  Reading: 'أقرأ الآن',
  Saved: 'المحفوظة',
  Imported: 'المستوردة',
  'Want to read': 'أريد قراءته',
  Finished: 'أنهيته',
  Dropped: 'توقفت',
  'Add manually': 'إضافة يدوية',
  Backup: 'نسخ احتياطي',
  'All shelves': 'كل الرفوف',
  Recent: 'الأحدث',
  Title: 'العنوان',
  Author: 'المؤلف',
  Rating: 'التقييم',
  'Search library': 'بحث في المكتبة',
  'Search by title or author': 'ابحث بالعنوان أو المؤلف',
  'Search journal': 'بحث في اليوميات',
  'Search notes, reviews or tags': 'ابحث في الملاحظات والمراجعات والوسوم',
  'Reset filters': 'مسح عوامل التصفية',
  'No matching books.': 'لا توجد كتب مطابقة.',
  'No matching books on this shelf.': 'لا توجد كتب مطابقة على هذا الرف.',
  'Tap a bookmark to save a book.': 'اضغط على علامة الحفظ لحفظ كتاب.',
  'Open a book to start reading.': 'افتح كتابًا لبدء القراءة.',
  'Import an EPUB to add it here.': 'استورد ملف EPUB لإضافته هنا.',
  'Add a book to get started.': 'أضف كتابًا للبدء.',
  'Library backup': 'نسخة المكتبة الاحتياطية',
  'Create backup': 'إنشاء نسخة احتياطية',
  Restore: 'استعادة',
  Close: 'إغلاق',
  Clear: 'مسح',
  Back: 'رجوع',
  Done: 'تم',
  Cancel: 'إلغاء',
  'Add book': 'إضافة كتاب',
  'Edit book': 'تعديل الكتاب',
  'Create shelf': 'إنشاء رف',
  'Book details': 'تفاصيل الكتاب',
  Status: 'الحالة',
  Shelf: 'الرف',
  Sort: 'الترتيب',
  'Choose or create': 'اختر أو أنشئ',
  'Scan ISBN': 'مسح الباركود',
  'Change cover': 'تغيير الغلاف',
  'Delete book': 'حذف الكتاب',
  'Save book': 'حفظ الكتاب',
  'From your journal': 'من يومياتك',
  'Edit review': 'تعديل المراجعة',
  'Write review': 'كتابة مراجعة',
  'New note': 'ملاحظة جديدة',
  'My review': 'مراجعتي',
  'Save review': 'حفظ المراجعة',
  'Save entry': 'حفظ',
  'Share image': 'مشاركة صورة',
  Delete: 'حذف',
  Tags: 'الوسوم',
  Highlight: 'تظليل',
  Yellow: 'أصفر',
  Green: 'أخضر',
  Pink: 'وردي',
  Note: 'ملاحظة',
  'Edit highlight': 'تعديل التظليل',
  'Export .md': 'تصدير .md',
  'Write here…': 'اكتب هنا…',
  'e.g. nature, ideas': 'مثال: الطبيعة، أفكار',
  'Bookmarked page': 'صفحة محفوظة',
  'No matching journal entries.': 'لا توجد نتائج مطابقة.',
  'Save passages in the reader or add a note from book details.':
    'احفظ مقاطع أثناء القراءة أو أضف ملاحظة من تفاصيل الكتاب.',
  'Unread on your shelf': 'كتب لم تقرأها',
  'Explore Open Library': 'استكشف المكتبة المفتوحة',
  'Title or author': 'العنوان أو المؤلف',
  Search: 'بحث',
  'Only your search goes to Open Library.': 'يُرسل نص البحث فقط إلى المكتبة المفتوحة.',
  'No books found.': 'لا توجد كتب.',
  'Searching…': 'جارٍ البحث…',
  'Reading style': 'نمط القراءة',
  'Page turn': 'تقليب الصفحات',
  Paper: 'ورقي',
  Swift: 'سريع',
  Instant: 'فوري',
  Ivory: 'عاجي',
  Sepia: 'بني فاتح',
  White: 'أبيض',
  Typeface: 'الخط',
  'Text size': 'حجم النص',
  'Line height': 'تباعد الأسطر',
  Margins: 'الهوامش',
  'Keep screen awake': 'إبقاء الشاشة مضاءة',
  'Lock orientation': 'تثبيت الاتجاه',
  'Save this page': 'حفظ الصفحة',
  'Save to journal': 'حفظ في اليوميات',
  'Add a thought (optional)': 'أضف فكرة (اختياري)',
  'In this book': 'في هذا الكتاب',
  'Search in this book': 'ابحث في هذا الكتاب',
  Define: 'تعريف',
  'No matches. Try another phrase.': 'لا نتائج. جرّب عبارة أخرى.',
  'Contents and search': 'الفهرس والبحث',
  'Next page': 'الصفحة التالية',
  'Previous page': 'الصفحة السابقة',
  'Night mode': 'الوضع الليلي',
  'Save page': 'حفظ الصفحة',
  'Back to library': 'عودة للمكتبة',
  'Reading position': 'موضع القراءة',
  'Edit entry': 'تعديل',
  Favorite: 'المفضلة',
  Find: 'بحث',
  Bold: 'عريض',
  Italic: 'مائل',
  Strike: 'مشطوب',
  Black: 'أسود',
  Clay: 'طيني',
  Indigo: 'نيلي',
  Berry: 'توتي',
  Light: 'فاتح',
  Dark: 'داكن',
  System: 'النظام',
  'Look up on Wiktionary': 'بحث في ويكاموس',
  'Cancel highlight': 'إلغاء التظليل',
  'Animations are off while reduced motion is enabled.': 'الحركات متوقفة لأن تقليل الحركة مفعّل.',
  'Show reading controls': 'إظهار أدوات القراءة',
  'Couldn’t open this book. Try a DRM-free EPUB.': 'تعذّر فتح الكتاب. جرّب ملف EPUB غير محمي.',
  'Reading progress': 'تقدّم القراءة',
  'Restore file': 'ملف الاستعادة',
  'Filter books': 'تصفية الكتب',
  'Catalogue search': 'البحث في الفهرس',
  Main: 'التنقّل الرئيسي',
  Writing: 'الكتابة',
  'Close contents': 'إغلاق الفهرس',
  'First 100 matches': 'أول ١٠٠ نتيجة',
  'Could not search this book.': 'تعذّر البحث في هذا الكتاب.',
  'Catalogue unavailable. You can still read offline.':
    'الفهرس غير متاح. يمكنك متابعة القراءة دون اتصال.',
  'Could not open the shared EPUB. Try Import.': 'تعذّر فتح الكتاب المشترك. جرّب الاستيراد.',
  'Local recovery copy unavailable. Create a manual backup.':
    'نسخة الاستعادة المحلية غير متاحة. أنشئ نسخة احتياطية يدويًا.',
  'File cleanup incomplete.': 'لم يكتمل حذف الملفات.',
  'Backup prepared. Keep a copy outside the app.':
    'تم إعداد النسخة الاحتياطية. احفظها خارج التطبيق.',
  'All books already exist. Nothing changed.': 'جميع الكتب موجودة بالفعل. لم يتغيّر شيء.',
  'Restore failed. Check the mobile backup and storage.':
    'فشلت الاستعادة. تحقق من نسخة الهاتف ومساحة التخزين.',
  'Export canceled or unavailable.': 'أُلغي التصدير أو أنه غير متاح.',
  'Local storage unavailable.': 'التخزين المحلي غير متاح.',
  'Could not save changes. Check device storage.': 'تعذّر حفظ التغييرات. تحقق من مساحة التخزين.',
  'Choose an EPUB up to 300 MB.': 'اختر ملف EPUB لا يتجاوز ٣٠٠ ميغابايت.',
  'Couldn’t import this EPUB. Check the file and available storage.':
    'تعذّر استيراد الكتاب. تحقق من الملف والمساحة المتاحة.',
  'Cannot open this image.': 'تعذّر فتح الصورة.',
  'Share canceled or quote too long.': 'أُلغيت المشاركة أو الاقتباس طويل جدًا.',
  'Working…': 'جارٍ التنفيذ…',
  'Adding…': 'جارٍ الإضافة…',
  'Unknown author': 'مؤلف غير معروف',
  serif: 'مذيّل',
  'sans-serif': 'بلا تذييل',
  monospace: 'ثابت العرض'
}

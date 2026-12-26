import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { logClientError } from "./errorLog";
import { storage } from "./firebase";

// ملفات المستخدم في Storage: اسم ثابت لكل نوع جوه فولدر صاحبه، فالرفع الجديد بيكتب فوق القديم ومبيسيبش ملفات متروكة.
// الملفات اللي اترفعت قبل كده باسمها الأصلي (cvs/{uid}/<اسم الملف>) لسه بتتعرض من اللينك المحفوظ، وبتتمسح أول ما صاحبها يغيّرها.
const STORED_FILES = {
  cv: { folder: "cvs", name: "cv.pdf", maxBytes: 5 * 1024 * 1024 },
  photo: { folder: "photos", name: "photo", maxBytes: 2 * 1024 * 1024 },
  logo: { folder: "logos", name: "logo", maxBytes: 2 * 1024 * 1024 },
} as const;

export type StoredFileKind = keyof typeof STORED_FILES;

function fixedPath(kind: StoredFileKind, uid: string) {
  return `${STORED_FILES[kind].folder}/${uid}/${STORED_FILES[kind].name}`;
}

// null = الملف سليم. المتصفح أحيانًا مبيعرفش نوع الـPDF (type فاضي)، ساعتها بنعتمد على الامتداد.
export function storedFileProblem(kind: StoredFileKind, file: File): "type" | "size" | null {
  const validType =
    kind === "cv"
      ? file.type === "application/pdf" || (file.type === "" && /\.pdf$/i.test(file.name))
      : file.type.startsWith("image/") && !file.type.startsWith("image/svg");
  if (!validType) return "type";
  return file.size >= STORED_FILES[kind].maxBytes ? "size" : null;
}

// المسح بيحصل في الخلفية بعد الحفظ. الرفع بيستناه، عشان مسح متأخر ميشيلش ملف جديد اترفع على نفس الاسم الثابت.
let pendingDelete: Promise<void> = Promise.resolve();

export async function uploadStoredFile(kind: StoredFileKind, uid: string, file: File): Promise<string> {
  await pendingDelete;
  const fileRef = ref(storage, fixedPath(kind, uid));
  await uploadBytes(fileRef, file, { contentType: kind === "cv" ? "application/pdf" : file.type });
  return getDownloadURL(fileRef);
}

// مسار الملف من لينك التحميل، بس لو في الـbucket بتاعنا وجوه فولدر المستخدم نفسه. أي حاجة تانية (Drive، ملف حد تاني) = null.
function ownStoredPath(kind: StoredFileKind, uid: string, url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const { hostname, pathname } = new URL(url);
    const match = pathname.match(/^\/v0\/b\/([^/]+)\/o\/([^/]+)$/);
    if (hostname !== "firebasestorage.googleapis.com" || !match) return null;
    if (decodeURIComponent(match[1]) !== storage.app.options.storageBucket) return null;
    const path = decodeURIComponent(match[2]);
    const [folder, owner, name, ...rest] = path.split("/");
    return folder === STORED_FILES[kind].folder && owner === uid && name && rest.length === 0 ? path : null;
  } catch {
    return null;
  }
}

async function deleteStoredPath(kind: StoredFileKind, path: string) {
  try {
    await deleteObject(ref(storage, path));
  } catch (err) {
    const code = (err as { code?: string } | null)?.code || "unknown";
    if (code === "storage/object-not-found") return;
    // الكود والنوع بس: رسالة Firebase الأصلية فيها مسار الملف (واسمه)
    console.error("[storageFiles] فشل مسح ملف قديم", kind, code);
    void logClientError("stored_file_delete_failed", undefined, { code, kind });
  }
}

// بتتنادى بعد ما البروفايل يتحفظ باللينك الجديد (فاضي = الملف اتشال). بتمسح الملف اللي اللينك القديم بيشاور عليه، والملف
// بالاسم الثابت لو اللينك الجديد مش عليه. الفشل بيتسجل بس، ومبيأثرش على الحفظ.
export function deleteReplacedFile(kind: StoredFileKind, uid: string, previousURL: unknown, currentURL: string): void {
  if ((previousURL || "") === currentURL) return;
  const currentPath = ownStoredPath(kind, uid, currentURL);
  const previousPath = ownStoredPath(kind, uid, previousURL);
  if (currentPath && currentPath === previousPath) return;
  const paths = new Set([previousPath, fixedPath(kind, uid)]);
  for (const path of paths) {
    if (path && path !== currentPath) pendingDelete = pendingDelete.then(() => deleteStoredPath(kind, path));
  }
}

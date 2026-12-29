// Firestore وهمي في الذاكرة للاختبارات بس (من غير emulator ولا أي بيانات حقيقية). بيدعم اللي submitJobPost.js
// وcompanyAdmin.js بيستخدموه: doc/collection/get/getAll، where (== و>= و> و<=) مع count() وget() وlimit()، وrunTransaction
// (get/create/set/update/delete) بتحقق تفاؤلي، وdoc.update/delete وdb.batch() (update/set/delete) لدوال الحظر. DELETE_FIELD بيمثّل
// FieldValue.delete() (الحقل بيتشال في update). db.batch() بتدعم set بـmerge وشرط lastUpdateTime في update (زي Admin SDK: لو
// المستند اتغيّر الـbatch كله بيفشل بكود 9). كل مستند اتقرا
// جوه الـtransaction (حتى لو مش موجود) بيتسجل برقم نسخته، ولو اتغيّر قبل الـcommit الـtransaction بتتعاد (زي
// Firestore الحقيقي: محاولتين متزامنتين على نفس العداد عمرهم ما يكتبوا نفس القيمة).
const tick = () => new Promise((r) => setImmediate(r));
const DELETE_FIELD = Symbol("fake.FieldValue.delete");

function applyUpdate(current, data) {
  const out = { ...current };
  for (const [k, v] of Object.entries(data)) {
    if (v === DELETE_FIELD) delete out[k];
    else out[k] = v;
  }
  return out;
}

function cmp(a, b) {
  const av = a && typeof a.toMillis === "function" ? a.toMillis() : a;
  const bv = b && typeof b.toMillis === "function" ? b.toMillis() : b;
  return av < bv ? -1 : av > bv ? 1 : 0;
}

class Snapshot {
  constructor(ref, data, version) {
    this.ref = ref;
    this.updateTime = version;
    this.id = ref.id;
    this.exists = data !== undefined;
    this._data = data;
  }
  data() {
    return this._data === undefined ? undefined : { ...this._data };
  }
  get(field) {
    return this._data === undefined ? undefined : this._data[field];
  }
}

class DocRef {
  constructor(db, path) {
    this._db = db;
    this.path = path;
    this.id = path.split("/").pop();
  }
  collection(name) {
    return new CollectionRef(this._db, `${this.path}/${name}`);
  }
  async get() {
    await tick();
    return new Snapshot(this, this._db._read(this.path));
  }
  // زي Admin SDK: update على مستند مش موجود بيرمي NOT_FOUND
  async set(data) {
    await tick();
    this._db._write(this.path, data);
  }
  async update(data) {
    await tick();
    this._db._update(this.path, data);
  }
  async delete() {
    await tick();
    this._db._write(this.path, undefined);
  }
}

class Query {
  constructor(db, path, filters = []) {
    this._db = db;
    this.path = path;
    this._filters = filters;
  }
  where(field, op, value) {
    const q = new Query(this._db, this.path, [...this._filters, { field, op, value }]);
    q._limit = this._limit;
    q._group = this._group;
    return q;
  }
  limit(n) {
    const q = new Query(this._db, this.path, this._filters);
    q._limit = n;
    q._group = this._group;
    return q;
  }
  // get() بترتّب بالـid أصلًا، فـorderBy(documentId) وselect مبيغيّروش حاجة هنا
  orderBy() {
    return this;
  }
  select() {
    return this;
  }
  startAfter(id) {
    const q = new Query(this._db, this.path, this._filters);
    q._limit = this._limit;
    q._group = this._group;
    q._after = id;
    return q;
  }
  async get() {
    await tick();
    const paths = this._matches().sort().filter((p) => !this._after || p.split("/").pop() > this._after);
    const limited = this._limit === undefined ? paths : paths.slice(0, this._limit);
    const docs = limited.map((p) => new Snapshot(new DocRef(this._db, p), this._db._read(p), this._db._version(p)));
    return { docs, size: docs.length, empty: docs.length === 0 };
  }
  _matches() {
    const out = [];
    for (const [p, entry] of this._db._docs) {
      if (entry.data === undefined) continue;
      const parent = p.slice(0, p.lastIndexOf("/"));
      if (this._group ? parent.split("/").pop() !== this._group : parent !== this.path) continue;
      const ok = this._filters.every(({ field, op, value }) => {
        const v = entry.data[field];
        if (v === undefined || v === null) return false;
        if (op === "==") return cmp(v, value) === 0;
        if (op === ">=") return cmp(v, value) >= 0;
        if (op === ">") return cmp(v, value) > 0;
        if (op === "<=") return cmp(v, value) <= 0;
        if (op === "in") return value.includes(v);
        throw new Error(`fake: op ${op} مش مدعوم`);
      });
      if (ok) out.push(p);
    }
    return out;
  }
  count() {
    return {
      get: async () => {
        await tick();
        const n = this._matches().length;
        return { data: () => ({ count: n }) };
      },
    };
  }
}

class CollectionRef extends Query {
  // من غير id = id تلقائي، زي Admin SDK
  doc(id = `auto${++this._db._autoId}`) {
    return new DocRef(this._db, `${this.path}/${id}`);
  }
  async add(data) {
    const ref = this.doc();
    await ref.set(data);
    return ref;
  }
  // زي Admin SDK: بيرجّع كمان المستندات اللي مالهاش غير subcollections
  async listDocuments() {
    await tick();
    const ids = new Set();
    for (const [p, entry] of this._db._docs) {
      if (entry.data !== undefined && p.startsWith(`${this.path}/`)) ids.add(p.slice(this.path.length + 1).split("/")[0]);
    }
    return [...ids].map((id) => this.doc(id));
  }
}

class Transaction {
  constructor(db) {
    this._db = db;
    this._reads = new Map();
    this._writes = [];
  }
  async get(ref) {
    await tick();
    const entry = this._db._docs.get(ref.path);
    this._reads.set(ref.path, entry ? entry.version : 0);
    return new Snapshot(ref, entry ? entry.data : undefined);
  }
  create(ref, data) {
    this._writes.push({ type: "create", path: ref.path, data });
    return this;
  }
  set(ref, data) {
    this._writes.push({ type: "set", path: ref.path, data });
    return this;
  }
  update(ref, data) {
    this._writes.push({ type: "update", path: ref.path, data });
    return this;
  }
  delete(ref) {
    this._writes.push({ type: "delete", path: ref.path, data: undefined });
    return this;
  }
}

class FakeFirestore {
  constructor() {
    this._docs = new Map();
    this._autoId = 0;
    this.transactionAttempts = 0;
    this.batchCommits = 0;
  }
  collection(name) {
    return new CollectionRef(this, name);
  }
  doc(path) {
    return new DocRef(this, path);
  }
  collectionGroup(name) {
    const q = new Query(this, name);
    q._group = name;
    return q;
  }
  async recursiveDelete(ref) {
    await tick();
    for (const p of [...this._docs.keys()]) if (p === ref.path || p.startsWith(`${ref.path}/`)) this._write(p, undefined);
  }
  bulkWriter() {
    const refs = [];
    return { delete: (ref) => void refs.push(ref), close: async () => { for (const r of refs) await r.delete(); } };
  }
  batch() {
    const ops = [];
    const checks = [];
    const b = {
      update: (ref, data, precondition) => {
        if (precondition) checks.push([ref.path, precondition.lastUpdateTime]);
        ops.push(() => this._update(ref.path, data));
        return b;
      },
      set: (ref, data, options) => {
        ops.push(() => this._write(ref.path, options?.merge ? applyUpdate(this._read(ref.path) || {}, data) : data));
        return b;
      },
      delete: (ref) => (ops.push(() => this._write(ref.path, undefined)), b),
      commit: async () => {
        await tick();
        if (checks.some(([path, version]) => this._version(path) !== version)) throw Object.assign(new Error("FAILED_PRECONDITION"), { code: 9 });
        this.batchCommits += 1;
        ops.forEach((op) => op());
      },
    };
    return b;
  }
  _update(path, data) {
    const current = this._read(path);
    if (current === undefined) {
      const err = new Error(`NOT_FOUND: ${path}`);
      err.code = 5;
      throw err;
    }
    this._write(path, applyUpdate(current, data));
  }
  async getAll(...refs) {
    await tick();
    // آخر عنصر ممكن يكون خيارات ({ fieldMask }) مش مستند
    return refs.filter((r) => r instanceof DocRef).map((r) => new Snapshot(r, this._read(r.path), this._version(r.path)));
  }
  _version(path) {
    return this._docs.get(path)?.version || 0;
  }
  _read(path) {
    const e = this._docs.get(path);
    return e && e.data !== undefined ? { ...e.data } : undefined;
  }
  _write(path, data) {
    const e = this._docs.get(path);
    this._docs.set(path, { data: data === undefined ? undefined : { ...data }, version: (e ? e.version : 0) + 1 });
  }
  async runTransaction(fn) {
    for (let attempt = 0; attempt < 5; attempt++) {
      this.transactionAttempts += 1;
      const tx = new Transaction(this);
      const result = await fn(tx); // أي error من جوه بيطلع زي ما هو (زي Admin SDK)
      await tick();
      const conflict = [...tx._reads].some(([p, v]) => (this._docs.get(p)?.version || 0) !== v);
      if (conflict) continue;
      for (const w of tx._writes) {
        if (w.type === "create" && this._read(w.path) !== undefined) {
          const err = new Error(`ALREADY_EXISTS: ${w.path}`);
          err.code = 6;
          throw err;
        }
      }
      tx._writes.forEach((w) => (w.type === "update" ? this._update(w.path, w.data) : this._write(w.path, w.data)));
      return result;
    }
    throw new Error("fake: transaction اتعادت 5 مرات");
  }
  // أدوات للاختبار
  seed(path, data) {
    this._write(path, data);
  }
  remove(path) {
    this._write(path, undefined);
  }
  data(path) {
    return this._read(path);
  }
}

// Firebase Auth وهمي: المستخدمين اللي في users موجودين، والباقي بيرمي auth/user-not-found زي getAuth() الحقيقي
class FakeAuth {
  constructor(users = {}) {
    this.users = new Map(Object.entries(users).map(([uid, u]) => [uid, { uid, disabled: false, ...u }]));
    this.calls = [];
  }
  _get(uid) {
    const u = this.users.get(uid);
    if (!u) {
      const err = new Error("There is no user record corresponding to the provided identifier.");
      err.code = "auth/user-not-found";
      throw err;
    }
    return u;
  }
  async getUser(uid) {
    await tick();
    return { ...this._get(uid) };
  }
  async updateUser(uid, props) {
    await tick();
    this.calls.push(["updateUser", uid, props]);
    Object.assign(this._get(uid), props);
  }
  async revokeRefreshTokens(uid) {
    await tick();
    this.calls.push(["revokeRefreshTokens", uid]);
    this._get(uid);
  }
  async deleteUser(uid) {
    await tick();
    this.calls.push(["deleteUser", uid]);
    this._get(uid);
    this.users.delete(uid);
  }
  async _find(field, value) {
    await tick();
    return { ...this._get([...this.users.values()].find((u) => u[field] === value)?.uid) };
  }
  getUserByEmail(email) {
    return this._find("email", email);
  }
  getUserByPhoneNumber(phone) {
    return this._find("phoneNumber", phone);
  }
}

// Storage bucket وهمي: files = مسارات الملفات. failOn = جزء من اسم ملف مسحه بيفشل.
class FakeBucket {
  constructor() {
    this.files = new Set();
    this.failOn = null;
  }
  async getFiles({ prefix }) {
    await tick();
    const names = [...this.files].filter((name) => name.startsWith(prefix));
    return [names.map((name) => ({ name, delete: () => this._delete(name) }))];
  }
  async _delete(name) {
    await tick();
    if (this.failOn && name.includes(this.failOn)) throw Object.assign(new Error(`failed ${name}`), { code: 503 });
    this.files.delete(name);
  }
}

module.exports = { FakeFirestore, FakeAuth, FakeBucket, DELETE_FIELD };

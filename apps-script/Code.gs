const KEMAH_LEVELS = ['sd', 'smp', 'sma'];
const LEVEL_META = {
  sd:  { label: 'SD - MI', sheetName: 'SD - MI' },
  smp: { label: 'SMP - MTS', sheetName: 'SMP - MTS' },
  sma: { label: 'SMA - SMK - MA', sheetName: 'SMA - SMK - MA' }
};

const PROP_BG_IMAGE = 'KEMAH_BG_IMAGE_ALL';
const PROP_BANNER_PREFIX = 'KEMAH_BANNER_TEXT_';
const PROP_GALLERY_PREFIX = 'KEMAH_GALLERY_';
const PROP_GALLERY_FOLDER_ID = 'KEMAH_GALLERY_FOLDER_ID';
const PROP_SHEET_DATA_PREFIX = 'KEMAH_SHEET_DATA_';
const PROP_ADMIN_USER = 'KEMAH_ADMIN_USER';
const PROP_ADMIN_PASS_HASH = 'KEMAH_ADMIN_PASS_HASH';

function doGet(e) {
  const page = String((e && e.parameter && e.parameter.page) || '').toLowerCase();
  const isAdminPage = page === 'admin';
  const tpl = HtmlService.createTemplateFromFile('Index');
  tpl.INITIAL_PAGE = isAdminPage ? 'admin' : 'public';

  return tpl.evaluate()
    .setTitle(isAdminPage ? 'Admin - Rekap Nilai Kemah Besar 2026' : 'Rekap Nilai Kemah Besar 2026')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const req = JSON.parse(raw);
    const action = String(req.action || '');
    const args = Array.isArray(req.args) ? req.args : [];

    const handlers = {
      getPublicKemahData: function() { return getPublicKemahData(args[0]); },
      getKemahAppearance: function() { return getKemahAppearance(); },
      loginAdmin: function() { return loginAdmin(args[0], args[1]); },
      logoutAdmin: function() { return logoutAdmin(args[0]); },
      getAdminSettings: function() { return getAdminSettings(args[0]); },
      saveAdminSettings: function() { return saveAdminSettings(args[0], args[1]); },
      getAdminKemahData: function() { return getAdminKemahData(args[0], args[1]); },
      saveKemahSheetData: function() { return saveKemahSheetData(args[0], args[1], args[2], args[3]); },
      saveKemahBgImage: function() { return saveKemahBgImage(args[0], args[1], args[2]); },
      saveKemahBannerText: function() { return saveKemahBannerText(args[0], args[1], args[2]); },
      saveKemahGallery: function() { return saveKemahGallery(args[0], args[1], args[2]); }
    };

    if (!handlers[action]) {
      return jsonOut_({ ok: false, error: 'Action tidak dikenal: ' + action });
    }
    const result = handlers[action]();
    return jsonOut_({ ok: true, result: result });
  } catch (err) {
    return jsonOut_({ ok: false, error: (err && err.message) ? err.message : String(err) });
  }
}

function sha256Hex_(input) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input || ''), Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}

function getOrInitAdminCreds_() {
  const props = PropertiesService.getScriptProperties();
  let user = props.getProperty(PROP_ADMIN_USER);
  let passHash = props.getProperty(PROP_ADMIN_PASS_HASH);
  if (!user) {
    user = 'admin';
    props.setProperty(PROP_ADMIN_USER, user);
  }
  if (!passHash) {
    passHash = sha256Hex_('admin123');
    props.setProperty(PROP_ADMIN_PASS_HASH, passHash);
  }
  return { user: user, passHash: passHash };
}

function loginAdmin(username, password) {
  const creds = getOrInitAdminCreds_();
  const u = String(username || '').trim();
  const pHash = sha256Hex_(String(password || ''));
  if (u !== creds.user || pHash !== creds.passHash) {
    throw new Error('Username atau password admin salah.');
  }
  const token = Utilities.getUuid();
  const cache = CacheService.getScriptCache();
  const props = PropertiesService.getScriptProperties();
  cache.put('ADMIN_TOKEN_' + token, u, 21600);
  props.setProperty('ADMIN_TOKEN_' + token, JSON.stringify({ user: u, createdAt: Date.now() }));
  return { ok: true, token: token, username: u };
}

function logoutAdmin(token) {
  const t = String(token || '').trim();
  if (!t) return { ok: true };
  CacheService.getScriptCache().remove('ADMIN_TOKEN_' + t);
  PropertiesService.getScriptProperties().deleteProperty('ADMIN_TOKEN_' + t);
  return { ok: true };
}

function assertAdminToken_(token) {
  const t = String(token || '').trim();
  if (!t) throw new Error('Sesi admin tidak valid. Silakan login ulang.');
  const cache = CacheService.getScriptCache();
  if (cache.get('ADMIN_TOKEN_' + t)) return;
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_TOKEN_' + t)) {
    throw new Error('Sesi admin berakhir. Silakan login ulang.');
  }
}

function getAdminSettings(token) {
  assertAdminToken_(token);
  const creds = getOrInitAdminCreds_();
  return { username: creds.user };
}

function saveAdminSettings(token, newUsername) {
  assertAdminToken_(token);
  const clean = String(newUsername || '').trim();
  if (!clean) throw new Error('Username tidak boleh kosong.');
  PropertiesService.getScriptProperties().setProperty(PROP_ADMIN_USER, clean);
  return { ok: true, username: clean };
}

function writeChunkedProp_(key, jsonStr) {
  const props = PropertiesService.getScriptProperties();
  const chunkSize = 8000;
  const oldCount = Number(props.getProperty(key + '_CHUNKS') || '0');
  for (let i = 0; i < oldCount; i++) {
    props.deleteProperty(key + '_' + i);
  }
  const str = String(jsonStr || '');
  const total = Math.ceil(str.length / chunkSize);
  props.setProperty(key + '_CHUNKS', String(total));
  for (let i = 0; i < total; i++) {
    props.setProperty(key + '_' + i, str.slice(i * chunkSize, (i + 1) * chunkSize));
  }
}

function readChunkedProp_(key, fallbackJson) {
  const props = PropertiesService.getScriptProperties();
  const total = Number(props.getProperty(key + '_CHUNKS') || '0');
  if (!total) return fallbackJson;
  let out = '';
  for (let i = 0; i < total; i++) {
    out += props.getProperty(key + '_' + i) || '';
  }
  return out || fallbackJson;
}

function getOrCreateGalleryFolder_() {
  const props = PropertiesService.getScriptProperties();
  const folderId = props.getProperty(PROP_GALLERY_FOLDER_ID);
  if (folderId) {
    try {
      const f = DriveApp.getFolderById(folderId);
      if (f && !f.isTrashed()) return f;
    } catch (_) {}
  }
  const folder = DriveApp.createFolder('Kemah_Besar_2026_Gallery');
  try { folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (_) {}
  props.setProperty(PROP_GALLERY_FOLDER_ID, folder.getId());
  return folder;
}

function dataUrlToBlob_(dataUrl, fallbackName) {
  const m = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!m) return null;
  const mime = m[1];
  const ext = mime.indexOf('png') !== -1 ? 'png' : (mime.indexOf('webp') !== -1 ? 'webp' : 'jpg');
  const bytes = Utilities.base64Decode(m[2]);
  return Utilities.newBlob(bytes, mime, (fallbackName || 'banner') + '.' + ext);
}

function uploadGalleryItemToDrive_(item, key) {
  if (!item || typeof item !== 'object') return null;
  const id = String(item.id || ('img_' + Date.now()));
  const caption = String(item.caption || 'Banner');
  let url = String(item.url || item.dataUrl || '').trim();
  if (url.indexOf('data:image/') === 0) {
    const folder = getOrCreateGalleryFolder_();
    const blob = dataUrlToBlob_(url, (key || 'all') + '_' + id);
    if (blob) {
      const file = folder.createFile(blob);
      try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (_) {}
      url = 'https://lh3.googleusercontent.com/d/' + file.getId();
    }
  }
  return {
    id: id,
    caption: caption,
    url: url,
    dataUrl: url,
    updatedAt: String(item.updatedAt || new Date().toISOString())
  };
}

function saveKemahBgImage(token, scope, url) {
  assertAdminToken_(token);
  const cleanUrl = String(url || '').trim();
  const props = PropertiesService.getScriptProperties();
  if (cleanUrl) props.setProperty(PROP_BG_IMAGE, cleanUrl);
  else props.deleteProperty(PROP_BG_IMAGE);
  return { ok: true, bgImage: cleanUrl };
}

function saveKemahBannerText(token, levelKey, payload) {
  assertAdminToken_(token);
  const clean = {
    title: String((payload && payload.title) || ''),
    subtitle: String((payload && payload.subtitle) || ''),
    subtitle2: String((payload && payload.subtitle2) || '')
  };
  const props = PropertiesService.getScriptProperties();
  KEMAH_LEVELS.forEach(function(k) {
    props.setProperty(PROP_BANNER_PREFIX + k, JSON.stringify(clean));
  });
  return { ok: true, levelKey: 'all', bannerText: clean };
}

function saveKemahGallery(token, levelKey, items) {
  assertAdminToken_(token);
  const arr = Array.isArray(items) ? items : [];
  const savedItems = arr.map(function(it) { return uploadGalleryItemToDrive_(it, 'all'); }).filter(Boolean);
  KEMAH_LEVELS.forEach(function(k) {
    writeChunkedProp_(PROP_GALLERY_PREFIX + k, JSON.stringify(savedItems));
  });
  return { ok: true, levelKey: 'all', count: savedItems.length, items: savedItems };
}

function getKemahAppearance() {
  const props = PropertiesService.getScriptProperties();
  const bgImage = props.getProperty(PROP_BG_IMAGE) || '';
  const gallery = {};
  const bannerText = {};

  let sharedGal = [];
  let sharedTxt = { title: '', subtitle: '', subtitle2: '' };

  for (let i = 0; i < KEMAH_LEVELS.length; i++) {
    const k = KEMAH_LEVELS[i];
    try {
      const parsedGal = JSON.parse(readChunkedProp_(PROP_GALLERY_PREFIX + k, '[]'));
      if (Array.isArray(parsedGal) && parsedGal.length) { sharedGal = parsedGal; break; }
    } catch (_) {}
  }
  for (let i = 0; i < KEMAH_LEVELS.length; i++) {
    const k = KEMAH_LEVELS[i];
    try {
      const parsedTxt = JSON.parse(props.getProperty(PROP_BANNER_PREFIX + k) || '{}');
      if (parsedTxt && (parsedTxt.title || parsedTxt.subtitle || parsedTxt.subtitle2)) {
        sharedTxt = {
          title: String(parsedTxt.title || ''),
          subtitle: String(parsedTxt.subtitle || ''),
          subtitle2: String(parsedTxt.subtitle2 || '')
        };
        break;
      }
    } catch (_) {}
  }

  KEMAH_LEVELS.forEach(function(k) {
    gallery[k] = sharedGal;
    bannerText[k] = sharedTxt;
  });

  return {
    bgImage: bgImage,
    gallery: gallery,
    bannerText: bannerText
  };
}

function getSpreadsheet_() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (ss) return ss;
  } catch (_) {}
  const id = PropertiesService.getScriptProperties().getProperty('KEMAH_SPREADSHEET_ID');
  if (!id) return null;
  try { return SpreadsheetApp.openById(id); } catch (_) { return null; }
}

function saveKemahSheetData(token, levelKey, blocks, status) {
  assertAdminToken_(token);
  const key = String(levelKey || '').toLowerCase();
  if (KEMAH_LEVELS.indexOf(key) === -1) throw new Error('Tingkat tidak valid.');
  const meta = LEVEL_META[key];
  const cleanBlocks = Array.isArray(blocks) ? blocks : [];
  const cleanStatus = String(status || 'Diumumkan');

  const payload = {
    key: key,
    label: meta.label,
    sheetName: meta.sheetName,
    status: cleanStatus,
    blocks: cleanBlocks,
    updatedAt: new Date().toISOString()
  };
  writeChunkedProp_(PROP_SHEET_DATA_PREFIX + key, JSON.stringify(payload));

  const ss = getSpreadsheet_();
  if (ss) {
    const sh = ss.getSheetByName(meta.sheetName);
    if (sh) sh.getRange('A1').setValue(JSON.stringify(payload));
  }

  let rowCount = 0;
  cleanBlocks.forEach(function(b) {
    if (Array.isArray(b.rows)) rowCount += b.rows.length;
  });

  return { ok: true, key: key, sheetName: meta.sheetName, count: rowCount };
}

function getAdminKemahData(token, levelKey) {
  assertAdminToken_(token);
  return getPublicKemahData(levelKey);
}

function getPublicKemahData(levelKey) {
  const key = String(levelKey || 'sd').toLowerCase();
  const meta = LEVEL_META[key] || LEVEL_META.sd;
  const app = getKemahAppearance();

  let sheetPayload = null;
  try {
    const raw = readChunkedProp_(PROP_SHEET_DATA_PREFIX + key, '');
    if (raw) sheetPayload = JSON.parse(raw);
  } catch (e) {
    sheetPayload = null;
  }

  if (!sheetPayload || !Array.isArray(sheetPayload.blocks) || !sheetPayload.blocks.length) {
    const ss = getSpreadsheet_();
    const sh = ss ? ss.getSheetByName(meta.sheetName) : null;
    if (sh) {
      const rawCell = String(sh.getRange('A1').getValue() || '').trim();
      if (rawCell.charAt(0) === '{') {
        try { sheetPayload = JSON.parse(rawCell); } catch (_) {}
      }
    }
  }

  return {
    key: key,
    label: meta.label,
    sheetName: meta.sheetName,
    status: (sheetPayload && sheetPayload.status) || 'Diumumkan',
    blocks: (sheetPayload && Array.isArray(sheetPayload.blocks)) ? sheetPayload.blocks : [],
    bgImage: app.bgImage,
    gallery: app.gallery[key] || [],
    bannerText: app.bannerText[key] || { title: '', subtitle: '', subtitle2: '' }
  };
}

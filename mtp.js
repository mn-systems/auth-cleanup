import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import {
    getFirestore,
    collection,
    doc,
    getDoc,
    getDocs,
    query,
    where,
    addDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

// Primary Firebase Project (UARM & Cloud Email Templates in "Email" collection)
const firebaseConfig = {
    apiKey: "AIzaSyDPm2za3Ho0Hd8Henuhq0KxAHyUQh-Hi-U",
    authDomain: "question-metabase.firebaseapp.com",
    databaseURL: "https://question-metabase-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "question-metabase",
    storageBucket: "question-metabase.firebasestorage.app",
    messagingSenderId: "770698198753",
    appId: "1:770698198753:web:59ae49d78b6013bab5c1a0",
    measurementId: "G-6ZP1FPMKSJ"
};

// Mail Delivery Firebase Project
const mailFirebaseConfig = {
    apiKey: "AIzaSyAo8Uzs4XZHDHTSTfgx59w5h5NlYuGC8s0",
    authDomain: "cloud-computer-4891a.firebaseapp.com",
    projectId: "cloud-computer-4891a",
    storageBucket: "cloud-computer-4891a.firebasestorage.app",
    messagingSenderId: "744203234287",
    appId: "1:744203234287:web:81d943ae9b75fd77dce41a",
    measurementId: "G-QE17C33TMN"
};

function getOrCreateNamedApp(config, appName) {
    const existing = getApps().find((a) => a.name === appName);
    return existing || initializeApp(config, appName);
}

const primaryApp = getOrCreateNamedApp(firebaseConfig, "mtpPrimaryApp");
const primaryDb = getFirestore(primaryApp);

const mailApp = getOrCreateNamedApp(mailFirebaseConfig, "mtpMailApp");
const mailDb = getFirestore(mailApp);

let cachedLocationPromise = null;

/* ================= RUNTIME DATA HELPERS ================= */

export function detectDeviceType() {
    const ua = navigator.userAgent || "";
    const isIPadOS = /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
    if (isIPadOS || /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
        return "Tablet";
    }
    if (/Macintosh|Mac OS X/i.test(ua)) return "Macbook";
    if (/Windows NT/i.test(ua)) return "Windows";
    if (/Android/i.test(ua)) return "Android";
    if (/iPhone|iPod/i.test(ua)) return "iPhone";
    if (/Linux/i.test(ua)) return "PC";
    return "Device";
}

export async function getApproximateLocation() {
    if (!cachedLocationPromise) {
        cachedLocationPromise = (async () => {
            try {
                const res = await fetch("https://ipapi.co/json/");
                if (res.ok) {
                    const data = await res.json();
                    if (data.city && data.country_name) {
                        return `${data.city}, ${data.country_name}`;
                    }
                    if (data.country_name) {
                        return data.country_name;
                    }
                }
            } catch (err) {
                // Fallback to timezone below
            }
            const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Unknown Region";
            return tz.replace(/_/g, " ");
        })();
    }
    return cachedLocationPromise;
}

export function resolveGenderRelation(userData = {}) {
    const explicitRelation = userData["Relation"] || userData["relation"];
    if (explicitRelation && String(explicitRelation).trim() !== "") {
        return String(explicitRelation).trim();
    }

    const gender = String(userData["Gender"] || userData["gender"] || "").trim().toLowerCase();
    if (gender === "male" || gender === "m" || gender === "boy") return "Son";
    if (gender === "female" || gender === "f" || gender === "girl") return "Daughter";

    return "Son/Daughter";
}

export function formatCurrentDate(dateObj = new Date()) {
    return dateObj.toLocaleDateString("en-US", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

export function formatCurrentTime(dateObj = new Date()) {
    return dateObj.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
    });
}

/* ================= USER & TEMPLATE FETCHERS ================= */

export async function fetchUserFromUarm({ email = "", lotus = "", phone = "" } = {}) {
    let q = null;
    if (email) {
        q = query(collection(primaryDb, "UARM"), where("Email", "==", String(email).trim()));
    } else if (lotus) {
        q = query(collection(primaryDb, "UARM"), where("Lotus", "==", String(lotus).trim()));
    } else if (phone) {
        q = query(collection(primaryDb, "UARM"), where("Phone Number", "==", String(phone).trim()));
    }

    if (!q) return null;

    const snap = await getDocs(q);
    if (snap.empty) return null;
    return snap.docs[0].data();
}

export async function fetchEmailTemplate(templateId) {
    if (!templateId) {
        throw new Error("Template ID is required.");
    }

    const templateSnap = await getDoc(doc(primaryDb, "Email", String(templateId).trim()));
    if (!templateSnap.exists()) {
        throw new Error(`Email template "${templateId}" not found in Email collection.`);
    }

    const data = templateSnap.data();
    return {
        id: templateSnap.id,
        Subject: data["Subject"] ?? data["subject"] ?? "",
        Body: data["Body"] ?? data["body"] ?? ""
    };
}

/* ================= PLACEHOLDER COLLECTION & RENDERING ================= */

export async function collectCustomData(userData = {}, options = {}) {
    const now = options.now instanceof Date ? options.now : new Date();
    const location = options.location || (await getApproximateLocation());

    const firstName = userData["First Name"] ?? userData["firstName"] ?? "";
    const lastName = userData["Last Name"] ?? userData["lastName"] ?? "";
    const email = userData["Email"] ?? userData["email"] ?? "";
    const phoneNumber = userData["Phone Number"] ?? userData["phoneNumber"] ?? userData["Phone"] ?? "";
    const genderRelation = options.genderRelation ?? resolveGenderRelation(userData);
    const dateStr = options.date ?? formatCurrentDate(now);
    const timeStr = options.time ?? formatCurrentTime(now);
    const deviceType = options.deviceType ?? detectDeviceType();
    const linkVal = options.link ?? "";

    return {
        // Angle-bracket user fields: <...>
        angleFields: {
            ...userData,
            "First Name": String(firstName),
            "Last Name": String(lastName),
            "Email": String(email),
            "Phone Number": String(phoneNumber),
            ...(options.extraAngleFields || {})
        },
        // Curly-dot runtime fields: {. ...}
        dotFields: {
            "Gender_Relation": String(genderRelation),
            "Date": String(dateStr),
            "Time": String(timeStr),
            "Location": String(location),
            "Device Type": String(deviceType),
            "Device": String(deviceType),
            "Link=": String(linkVal),
            "Link": String(linkVal),
            ...(options.extraDotFields || {})
        }
    };
}

export function renderTemplateText(templateText = "", customData = { angleFields: {}, dotFields: {} }) {
    if (!templateText) return "";

    let output = String(templateText);
    const angleFields = customData.angleFields || {};
    const dotFields = customData.dotFields || {};

    // Replace <Field Name> placeholders
    output = output.replace(/<([^<>]+)>/g, (fullMatch, key) => {
        const trimmedKey = key.trim();
        if (Object.prototype.hasOwnProperty.call(angleFields, trimmedKey)) {
            const val = angleFields[trimmedKey];
            return val !== undefined && val !== null ? String(val) : "";
        }
        return fullMatch;
    });

    // Replace {.Key} and {.Link=} placeholders
    output = output.replace(/\{\.([^{}]+)\}/g, (fullMatch, key) => {
        const trimmedKey = key.trim();
        if (Object.prototype.hasOwnProperty.call(dotFields, trimmedKey)) {
            const val = dotFields[trimmedKey];
            return val !== undefined && val !== null ? String(val) : "";
        }
        return fullMatch;
    });

    return output;
}

/* ================= MAIN SEND FUNCTION ================= */

/**
 * Fetches template from `question-metabase/Email/<templateId>`,
 * replaces all custom data points, and sends via `mailDb/Email`.
 *
 * @param {Object} params
 * @param {string} params.templateId - Document ID in `Email` collection (e.g. "auth_899822.login")
 * @param {string} [params.to] - Recipient email (defaults to user's Email)
 * @param {Object} [params.userData] - Existing UARM user data object (optional)
 * @param {string} [params.email] - Used to fetch user from UARM if userData is omitted
 * @param {string} [params.lotus] - Used to fetch user from UARM if userData is omitted
 * @param {string} [params.phone] - Used to fetch user from UARM if userData is omitted
 * @param {string} [params.from] - Sender address (default: "systemplx.mail")
 * @param {string} [params.link] - Value for {.Link=}
 * @param {Object} [params.extraAngleFields] - Extra <...> replacements
 * @param {Object} [params.extraDotFields] - Extra {. ...} replacements
 */
export async function sendTemplateEmail({
    templateId,
    to = "",
    userData = null,
    email = "",
    lotus = "",
    phone = "",
    from = "systemplx.mail",
    link = "",
    genderRelation,
    date,
    time,
    location,
    deviceType,
    extraAngleFields = {},
    extraDotFields = {}
} = {}) {
    let resolvedUser = userData;
    if (!resolvedUser && (email || lotus || phone || to)) {
        resolvedUser = await fetchUserFromUarm({
            email: email || to,
            lotus,
            phone
        });
    }
    resolvedUser = resolvedUser || {};

    const recipient = (to || resolvedUser["Email"] || email || "").trim();
    if (!recipient) {
        throw new Error("Recipient email address is missing.");
    }

    const [template, customData] = await Promise.all([
        fetchEmailTemplate(templateId),
        collectCustomData(resolvedUser, {
            link,
            genderRelation,
            date,
            time,
            location,
            deviceType,
            extraAngleFields,
            extraDotFields
        })
    ]);

    const renderedSubject = renderTemplateText(template.Subject, customData);
    const renderedBody = renderTemplateText(template.Body, customData);

    await addDoc(collection(mailDb, "Email"), {
        subject: renderedSubject,
        body: renderedBody,
        from,
        to: recipient,
        templateId,
        timestamp: serverTimestamp()
    });

    return {
        to: recipient,
        templateId,
        subject: renderedSubject,
        body: renderedBody
    };
}

if (typeof window !== "undefined") {
    window.MTP = {
        detectDeviceType,
        getApproximateLocation,
        resolveGenderRelation,
        fetchUserFromUarm,
        fetchEmailTemplate,
        collectCustomData,
        renderTemplateText,
        sendTemplateEmail
    };
}

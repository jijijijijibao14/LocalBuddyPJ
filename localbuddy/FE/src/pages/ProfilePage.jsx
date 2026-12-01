import { useCallback, useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Save,
  UserRound,
  ArrowLeft,
  Plus,
  Trash2,
  Upload,
  ChevronDown,
  X,
  Crown,
  CalendarDays,
  Clock,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import api, { mediaUrl } from "../services/api";

function todayString() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function isAvailabilityFuture(slot, now = Date.now()) {
  const endTime = new Date(`${slot.date}T${slot.endTime}:00+07:00`).getTime();
  return Number.isFinite(endTime) && endTime > now;
}

const AREAS = [
  "Hải Châu",
  "Thanh Khê",
  "Sơn Trà",
  "Ngũ Hành Sơn",
  "Liên Chiểu",
  "Cẩm Lệ",
  "Hòa Vang",
  "Hoàng Sa",
];
const LANGUAGES = [
  "Tiếng Việt",
  "Tiếng Anh",
  "Tiếng Pháp",
  "Tiếng Đức",
  "Tiếng Nhật",
  "Tiếng Hàn",
  "Tiếng Trung",
  "Tiếng Tây Ban Nha",
  "Tiếng Ý",
  "Tiếng Nga",
  "Tiếng Thái",
  "Tiếng Indonesia",
];
const INTERESTS = [
  { value: "Ẩm thực", labelKey: "interests.food" },
  { value: "cà phê", labelKey: "interests.coffee" },
  { value: "du lịch", labelKey: "interests.travel" },
];
function MultiSelectDropdown({ options, value, onChange, placeholder }) {
  const selectedLabels = options
    .filter((option) => value.includes(option.value))
    .map((option) => option.label);

  return (
    <details className="group relative mt-2">
      <summary className="field flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span className={selectedLabels.length ? "truncate" : "truncate text-slate-400"}>
          {selectedLabels.length ? selectedLabels.join(", ") : placeholder}
        </span>
        <ChevronDown
          size={16}
          className="shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="absolute left-0 right-0 z-20 mt-1 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm font-normal hover:bg-slate-50"
          >
            <input
              type="checkbox"
              checked={value.includes(option.value)}
              onChange={(event) => onChange(option.value, event.target.checked)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </details>
  );
}

export default function ProfilePage() {
  const { t } = useTranslation("profile");
  const { t: tLocal } = useTranslation("localDashboard");
  const navigate = useNavigate();
  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    bio: "",
    city: "Sơn Trà",
    areas: ["Sơn Trà"],
    languages: ["Tiếng Việt"],
    interests: ["du lịch"],
    avatar: "",
    profilePhotos: [],
    languageCertificates: [],
    pricePerHour: 100000,
  });
  const [avatarFile, setAvatarFile] = useState(null);
  const [profilePhotoFiles, setProfilePhotoFiles] = useState([]);
  const [avatarRemoved, setAvatarRemoved] = useState(false);
  const [profilePhotosChanged, setProfilePhotosChanged] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [photoPreviews, setPhotoPreviews] = useState([]);
  const [certificateFiles, setCertificateFiles] = useState({});

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(avatarFile);
    setAvatarPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  useEffect(() => {
    const urls = profilePhotoFiles.map((f) => URL.createObjectURL(f));
    setPhotoPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [profilePhotoFiles]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [role, setRole] = useState("traveler");
  const [accountUser, setAccountUser] = useState(null);
  const [availability, setAvailability] = useState([]);
  const [availabilityDate, setAvailabilityDate] = useState(todayString());
  const [availabilityStartTime, setAvailabilityStartTime] = useState("09:00");
  const [availabilityEndTime, setAvailabilityEndTime] = useState("17:00");
  const [availabilityDirty, setAvailabilityDirty] = useState(false);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const [availabilityMessage, setAvailabilityMessage] = useState("");
  const [isPremium, setIsPremium] = useState(() => {
    try {
      return Boolean(JSON.parse(localStorage.getItem("lb_user") || "{}")?.isPremium);
    } catch {
      return false;
    }
  });
  const [premiumCommission, setPremiumCommission] = useState(10);

  const loadAvailability = useCallback(async (isActive = () => true) => {
    try {
      const { data } = await api.get("/users/me/buddy-profile");
      if (!isActive()) return;
      if (availabilityDirty) {
        setAvailability((old) =>
          old.filter((slot) => isAvailabilityFuture(slot)),
        );
      } else {
        setAvailability(
          (data.availability || []).filter((slot) => isAvailabilityFuture(slot)),
        );
      }
      setAvailabilityError("");
    } catch (e) {
      if (isActive()) {
        setAvailabilityError(
          e.response?.data?.message || tLocal("errors.refreshAvailability"),
        );
      }
    }
  }, [availabilityDirty, tLocal]);

  useEffect(() => {
    api.get("/wallet/overview").then((res) => {
      if (res.data?.commissions?.premium) {
        setPremiumCommission(res.data.commissions.premium);
      }
    }).catch(() => {});

    let active = true;
    async function loadProfile() {
      try {
        const { data } = await api.get("/users/me");
        const user = data.user;
        if (!active) return;
        setAccountUser(user);
        setRole(user.role);
        setIsPremium(Boolean(user.isPremium));
        setForm({
          fullName: user.fullName || "",
          phone: user.phone || "",
          bio: user.bio || "",
          city: AREAS.includes(user.city) ? user.city : "Sơn Trà",
          areas: user.areas?.length
            ? user.areas.filter((area) => AREAS.includes(area))
            : [AREAS.includes(user.city) ? user.city : "Sơn Trà"],
          languages: user.languages?.length ? user.languages : ["Tiếng Việt"],
          interests: user.interests || [],
          avatar: user.avatar || "",
          profilePhotos: user.profilePhotos || [],
          languageCertificates:
            user.role === "local"
              ? user.languageCertificates?.length
                ? user.languageCertificates
                : (user.languages || []).map((language) => ({
                    language,
                    certificateUrl: "",
                  }))
              : [],
          pricePerHour: user.pricePerHour || 100000,
        });
      } catch (e) {
        if (active) setError(e.response?.data?.message || t("loadError"));
      } finally {
        if (active) setLoading(false);
      }
    }

    loadProfile();
    return () => {
      active = false;
    };
  }, [t]);

  useEffect(() => {
    if (role !== "local" || !accountUser?.profileComplete) return undefined;
    loadAvailability();
    const interval = window.setInterval(() => loadAvailability(), 60_000);
    return () => window.clearInterval(interval);
  }, [accountUser?.profileComplete, loadAvailability, role]);

  const change = (e) =>
    setForm((old) => ({ ...old, [e.target.name]: e.target.value }));
  const changeMulti = (field, value, checked) =>
    setForm((old) => ({
      ...old,
      [field]: checked
        ? [...new Set([...old[field], value])]
        : old[field].filter((item) => item !== value),
    }));
  const changeLanguage = (index, language) =>
    setForm((old) => {
      const rows = [...old.languageCertificates];
      rows[index] = { ...(rows[index] || {}), language };
      const languages = [
        ...new Set(rows.map((row) => row.language).filter(Boolean)),
      ];
      return { ...old, languageCertificates: rows, languages };
    });
  const addLanguage = () =>
    setForm((old) => ({
      ...old,
      languageCertificates: [
        ...old.languageCertificates,
        { language: "Tiếng Anh", certificateUrl: "" },
      ],
    }));
  const removeLanguage = (index) => {
    setForm((old) => {
      const rows = old.languageCertificates.filter((_, i) => i !== index);
      return {
        ...old,
        languageCertificates: rows,
        languages: [
          ...new Set(rows.map((row) => row.language).filter(Boolean)),
        ],
      };
    });
    setCertificateFiles((old) => {
      const next = {};
      Object.entries(old).forEach(([key, file]) => {
        const position = Number(key);
        if (position !== index) next[position > index ? position - 1 : position] = file;
      });
      return next;
    });
  };

  const canManageAvailability = Boolean(
    accountUser?.profileComplete && accountUser.kycStatus === "Verified",
  );

  function addAvailability() {
    setAvailabilityMessage("");
    setAvailabilityError("");
    if (!availabilityDate || availabilityEndTime <= availabilityStartTime) {
      setAvailabilityError(tLocal("errors.invalidSlot"));
      return;
    }
    if (
      new Date(`${availabilityDate}T${availabilityStartTime}:00+07:00`).getTime() <=
      Date.now()
    ) {
      setAvailabilityError(tLocal("errors.pastSlot"));
      return;
    }
    const overlaps = availability.some(
      (slot) =>
        slot.date === availabilityDate &&
        availabilityStartTime < slot.endTime &&
        availabilityEndTime > slot.startTime,
    );
    if (overlaps) {
      setAvailabilityError(tLocal("errors.overlap"));
      return;
    }
    setAvailability((old) =>
      [...old, {
        date: availabilityDate,
        startTime: availabilityStartTime,
        endTime: availabilityEndTime,
      }].sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.startTime.localeCompare(b.startTime),
      ),
    );
    setAvailabilityDirty(true);
  }

  async function saveAvailability() {
    setAvailabilityLoading(true);
    setAvailabilityError("");
    setAvailabilityMessage("");
    try {
      const { data } = await api.patch("/buddies/mine/availability", {
        availability,
      });
      setAvailability(
        (data.availability || []).filter((slot) => isAvailabilityFuture(slot)),
      );
      setAvailabilityDirty(false);
      setAvailabilityMessage(tLocal("messages.saved"));
    } catch (e) {
      setAvailabilityError(e.response?.data?.message || tLocal("errors.save"));
    } finally {
      setAvailabilityLoading(false);
    }
  }

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const data = new FormData();
      ["fullName", "phone", "bio", "city"].forEach((key) =>
        data.append(key, String(form[key] ?? "")),
      );
      data.append(
        "areas",
        JSON.stringify(role === "local" ? form.areas : [form.city]),
      );
      if (role === "local") {
        data.append("pricePerHour", String(form.pricePerHour ?? ""));
      }
      data.append(
        "languages",
        JSON.stringify([
          ...new Set(
            (role === "local"
              ? form.languageCertificates.map((row) => row.language)
              : form.languages
            ).filter(Boolean),
          ),
        ]),
      );
      if (role === "local") {
        data.append("interests", JSON.stringify(form.interests));
        data.append(
          "languageCertificates",
          JSON.stringify(
            form.languageCertificates.map(({ language, certificateUrl }) => ({
              language,
              certificateUrl: certificateUrl || "",
            })),
          ),
        );
      }
      if (avatarRemoved) data.append("avatar", "");
      if (avatarFile) data.append("avatarFile", avatarFile);
      if (role === "local") {
        if (profilePhotosChanged) {
          data.append("profilePhotos", JSON.stringify(form.profilePhotos));
        }
        profilePhotoFiles.forEach((file) => data.append("profilePhotoFiles", file));
      }
      if (role === "local") {
        Object.entries(certificateFiles).forEach(([index, file]) => {
          if (file) data.append(`certificate_${index}`, file);
        });
      }
      const response = await api.patch("/users/me", data);
      const updatedUser = response.data.user;
      localStorage.setItem(
        "lb_user",
        JSON.stringify({
          ...JSON.parse(localStorage.getItem("lb_user") || "{}"),
          ...updatedUser,
        }),
      );
      setAccountUser((old) => ({ ...old, ...updatedUser }));
      if (updatedUser?.isPremium !== undefined) {
        setIsPremium(Boolean(updatedUser.isPremium));
      }
      window.dispatchEvent(new Event("lb-auth-change"));
      setForm((old) => ({
        ...old,
        avatar: updatedUser.avatar ?? old.avatar,
        languages: updatedUser.languages || old.languages,
        interests: updatedUser.interests || old.interests,
        areas: updatedUser.areas || old.areas,
        city: updatedUser.city || old.city,
        profilePhotos: updatedUser.profilePhotos || old.profilePhotos,
        languageCertificates:
          updatedUser.languageCertificates || old.languageCertificates,
      }));
      if (role === "local" && updatedUser.profileComplete) {
        await loadAvailability();
      } else {
        setAvailability([]);
        setAvailabilityDirty(false);
      }
      setAvatarFile(null);
      setProfilePhotoFiles([]);
      setAvatarRemoved(false);
      setProfilePhotosChanged(false);
      setCertificateFiles({});
      setMessage(
        updatedUser.profileComplete
          ? t("saveSuccess")
          : t("saveIncomplete"),
      );
    } catch (e) {
      setError(e.response?.data?.message || t("updateError"));
    } finally {
      setSaving(false);
    }
  };

  if (loading)
    return <div className="container-page py-12">{t("loading")}</div>;
  return (
    <div className="container-page py-8">
      <Link
        to="/"
        className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-brand"
      >
        <ArrowLeft size={16} /> {t("backHome")}
      </Link>
      <div className={`mx-auto grid items-start gap-6 ${
        role === "local"
          ? "max-w-7xl lg:grid-cols-[minmax(0,1.4fr)_minmax(340px,0.8fr)]"
          : "max-w-3xl"
      }`}>
      <div
        className={`w-full panel p-6 sm:p-9 transition-all ${
          isPremium
            ? "border-2 border-amber-300 shadow-xl shadow-amber-500/10 ring-1 ring-amber-400/40"
            : ""
        }`}
      >
        {isPremium && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-gradient-to-r from-amber-500/15 via-amber-400/10 to-yellow-500/20 p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-amber-500 to-yellow-400 text-slate-950 shadow-md">
                <Crown size={22} className="fill-slate-950" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-black text-amber-950">Local Premium Partner</span>
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-800">
                    VIP Active
                  </span>
                </div>
                <p className="text-xs font-medium text-amber-800/90">
                  Hồ sơ ưu tiên hiển thị cao nhất & phí sàn đặc quyền chỉ {premiumCommission}%
                </p>
              </div>
            </div>
            <span className="rounded-xl border border-amber-300/80 bg-white/90 px-3 py-1.5 text-xs font-bold text-amber-900 shadow-sm">
              👑 Huy hiệu VIP kích hoạt
            </span>
          </div>
        )}
        <div className="flex items-center gap-3">
          <div
            className={`grid h-12 w-12 place-items-center rounded-xl ${
              isPremium
                ? "bg-gradient-to-br from-amber-500 to-amber-600 text-white shadow-md shadow-amber-500/20"
                : "bg-blue-50 text-brand"
            }`}
          >
            {isPremium ? <Crown size={24} className="fill-white" /> : <UserRound />}
          </div>
          <div>
            <p className="eyebrow">
              {isPremium ? "👑 LOCAL PREMIUM" : t("eyebrow", { role: role.toUpperCase() })}
            </p>
            <h1 className="text-2xl font-black text-navy">
              {t("title")}
            </h1>
          </div>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-500">
          {role === "local"
            ? t("introLocal")
            : t("introTraveler")}
        </p>
        <form onSubmit={submit} className="mt-6 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-bold text-slate-700">
            {t("fullName")}
            <input
              className="field mt-2"
              name="fullName"
              value={form.fullName}
              onChange={change}
              required
            />
          </label>
          <label className="text-sm font-bold text-slate-700">
            {t("phone")}
            <input
              className="field mt-2"
              name="phone"
              value={form.phone}
              onChange={change}
              placeholder="09xxxxxxxx"
              required
            />
          </label>
          {role === "local" ? (
            <div className="text-sm font-bold text-slate-700">
              {t("areasLocal")}
              <MultiSelectDropdown
                options={AREAS.map((area) => ({ value: area, label: t(`areas.${area}`) }))}
                value={form.areas}
                onChange={(value, checked) => changeMulti("areas", value, checked)}
                placeholder={t("areasPlaceholder")}
              />
              <span className="mt-1 block text-xs font-normal text-slate-500">
                {t("areasHint")}
              </span>
            </div>
          ) : (
            <label className="text-sm font-bold text-slate-700">
              {t("areaTraveler")}
              <select
                className="field mt-2"
                name="city"
                value={form.city}
                onChange={change}
                required
              >
                {AREAS.map((area) => (
                  <option key={area} value={area}>{t(`areas.${area}`)}</option>
                ))}
              </select>
            </label>
          )}
          <div className="text-sm font-bold text-slate-700">
            {t("avatar")}
            <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 p-3 text-sm font-semibold text-slate-600">
              <Upload size={16} />{" "}
              {avatarFile?.name || t("chooseImage")}
              <input
                className="hidden"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  setAvatarFile(e.target.files?.[0] || null);
                  e.target.value = "";
                }}
              />
            </label>
            {(avatarFile || form.avatar) && (
              <div className="relative mt-2 w-fit">
                <img
                  className={`h-24 w-24 rounded-xl object-cover ${
                    isPremium ? "ring-4 ring-amber-400 ring-offset-2 shadow-lg" : ""
                  }`}
                  src={avatarFile ? avatarPreview : mediaUrl(form.avatar)}
                  alt={t("avatar")}
                />
                {isPremium && (
                  <span
                    className="absolute -bottom-2 -right-2 grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-amber-500 to-yellow-400 text-slate-950 shadow-md ring-2 ring-white"
                    title="Huy hiệu Local VIP"
                  >
                    <Crown size={14} className="fill-slate-950" />
                  </span>
                )}
                <button
                  type="button"
                  disabled={saving}
                  className="absolute right-1 top-1 rounded-full bg-white p-1.5 text-rose-700 shadow"
                  aria-label={t("removeAvatar")}
                  title={t("removeAvatar")}
                  onClick={() => {
                    setAvatarFile(null);
                    setForm((old) => ({ ...old, avatar: "" }));
                    setAvatarRemoved(true);
                  }}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
          <label className="text-sm font-bold text-slate-700 sm:col-span-2">
            {t("bio")}
            <textarea
              className="field mt-2 min-h-24"
              name="bio"
              value={form.bio}
              onChange={change}
              placeholder={t("bioPlaceholder")}
            />
          </label>
          {role === "local" ? (
            <>
              <div className="text-sm font-bold text-slate-700 sm:col-span-2">
                {t("extraPhotos")}
                <label className="field mt-2 flex cursor-pointer items-center gap-2">
                  <span className="shrink-0 rounded border border-slate-300 bg-white px-2 py-1">{t("chooseFile")}</span>
                  <span className="min-w-0 truncate font-normal">
                    {profilePhotoFiles.length
                      ? t("selectedPhotos", { count: profilePhotoFiles.length })
                      : t("noFileSelected")}
                  </span>
                  <input
                    className="sr-only"
                    aria-label={t("extraPhotos")}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    onChange={(event) => {
                      const files = Array.from(event.target.files || []);
                      if (files.length) setProfilePhotoFiles(files.slice(0, 10));
                      event.target.value = "";
                    }}
                  />
                </label>
                <span className="mt-1 block text-xs font-normal text-slate-500">
                  {t("extraPhotosHint")}
                </span>
                {(profilePhotoFiles.length > 0 || form.profilePhotos?.length > 0) && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(form.profilePhotos || []).map((photo, index) => (
                      <div key={`${photo}-${index}`} className="relative">
                        <img
                          className="h-20 w-20 rounded-lg object-cover"
                          src={mediaUrl(photo)}
                          alt={t("photoAlt", { index: index + 1 })}
                        />
                        <button
                          type="button"
                          disabled={saving}
                          className="absolute right-1 top-1 rounded-full bg-white p-1.5 text-rose-700 shadow"
                          aria-label={t("removePhoto", { index: index + 1 })}
                          title={t("removePhoto", { index: index + 1 })}
                          onClick={() => {
                            setForm((old) => ({
                              ...old,
                              profilePhotos: old.profilePhotos.filter((_, i) => i !== index),
                            }));
                            setProfilePhotosChanged(true);
                          }}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    {profilePhotoFiles.map((photo, index) => (
                      <div key={`${photo.name}-${index}`} className="relative">
                        <img
                          className="h-20 w-20 rounded-lg object-cover"
                          src={photoPreviews[index]}
                          alt={t("newPhotoAlt", { index: index + 1 })}
                        />
                        <button
                          type="button"
                          disabled={saving}
                          className="absolute right-1 top-1 rounded-full bg-white p-1.5 text-rose-700 shadow"
                          aria-label={t("removeNewPhoto", { index: index + 1 })}
                          title={t("removeNewPhoto", { index: index + 1 })}
                          onClick={() => setProfilePhotoFiles((files) => files.filter((_, i) => i !== index))}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <span className="mt-2 block text-xs font-normal text-slate-500">
                  {t("photoRemovalHint")}
                </span>
              </div>
              <div className="sm:col-span-2 rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-extrabold text-navy">
                    {t("langCertTitle")}
                  </h2>
                  <span className="text-xs font-normal text-slate-500">
                    {t("certOptional")}
                  </span>
                </div>
                {form.languageCertificates.map((row, index) => (
                  <div
                    key={index}
                    className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                  >
                    <label className="text-xs font-bold text-slate-600">
                      {t("language")}
                      <select
                        className="field mt-1"
                        value={row.language || ""}
                        onChange={(e) => changeLanguage(index, e.target.value)}
                      >
                        {LANGUAGES.map((lang) => (
                          <option key={lang} value={lang}>
                            {t(`languages.${lang}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="min-w-0 text-xs font-bold text-slate-600">
                      <span>{t("certFile")}</span>
                      <div className="field mt-1 flex items-center gap-2 text-xs">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                        <span className="shrink-0 rounded border border-slate-300 bg-white px-2 py-1">{t("chooseFile")}</span>
                        <span className="min-w-0 truncate font-normal">
                          {certificateFiles[index]?.name || (row.certificateUrl ? t("certUploaded") : t("noFileSelected"))}
                        </span>
                        <input
                          className="sr-only"
                          aria-label={`${t("certFile")} - ${t(`languages.${row.language}`)}`}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,application/pdf"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setCertificateFiles((old) => ({
                              ...old,
                              [index]: file,
                            }));
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {(certificateFiles[index] || row.certificateUrl) && (
                      <button
                        type="button"
                        disabled={saving}
                        className="shrink-0 rounded p-1 text-slate-600 hover:bg-slate-200"
                        aria-label={t("removeCertificate")}
                        title={t("removeCertificate")}
                        onClick={() => {
                          setCertificateFiles((old) => {
                            const next = { ...old };
                            delete next[index];
                            return next;
                          });
                          setForm((old) => ({
                            ...old,
                            languageCertificates: old.languageCertificates.map((item, i) =>
                              i === index ? { ...item, certificateUrl: "" } : item),
                          }));
                        }}
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                      )}
                      </div>
                      {!certificateFiles[index] && row.certificateUrl && (
                        <a className="mt-1 inline-block font-normal text-emerald-700 underline" href={mediaUrl(row.certificateUrl)} target="_blank" rel="noreferrer">{t("viewCertificate")}</a>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn-light !px-3"
                      onClick={() => removeLanguage(index)}
                      aria-label={t("removeLanguage")}
                      title={t("removeLanguage")}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn-light mt-3"
                  onClick={addLanguage}
                >
                  <Plus size={15} /> {t("addLanguage")}
                </button>
                {!form.languageCertificates.length && (
                  <p className="mt-2 text-xs font-normal text-slate-500">
                    {t("noLanguages")}
                  </p>
                )}
              </div>
              <div className="text-sm font-bold text-slate-700 sm:col-span-2">
                <span>{t("experiences")}</span>
                <MultiSelectDropdown
                  options={INTERESTS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
                  value={form.interests}
                  onChange={(value, checked) =>
                    changeMulti("interests", value, checked)
                  }
                  placeholder={t("experiencesPlaceholder")}
                />
                <span className="mt-1 block text-xs font-normal text-slate-500">
                  {t("experiencesHint")}
                </span>
              </div>
            </>
          ) : (
            <div className="text-sm font-bold text-slate-700 sm:col-span-2">
              <span>{t("languagesUsed")}</span>
              <MultiSelectDropdown
                options={LANGUAGES.map((language) => ({
                  value: language,
                  label: t(`languages.${language}`),
                }))}
                value={form.languages}
                onChange={(value, checked) =>
                  changeMulti("languages", value, checked)
                }
                placeholder={t("languagesPlaceholder")}
              />
              <span className="mt-1 block text-xs font-normal text-slate-500">
                {t("languagesHint")}
              </span>
            </div>
          )}
          {role === "local" && (
            <label className="text-sm font-bold text-slate-700">
              {t("pricePerHour")}
              <input
                className="field mt-2"
                type="number"
                min="0"
                step="10000"
                name="pricePerHour"
                value={form.pricePerHour}
                onChange={change}
                required
              />
              <span className="mt-1 block text-xs font-normal text-slate-500">
                {t("priceHint")}
              </span>
            </label>
          )}
          {error && (
            <p className="sm:col-span-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
              {error}
            </p>
          )}
          {message && (
            <p className="sm:col-span-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
              {message}
            </p>
          )}
          <div className="sm:col-span-2 flex flex-wrap gap-3">
            <button disabled={saving} className="btn-primary" type="submit">
              <Save size={16} />
              {saving ? t("saving") : t("save")}
            </button>
            <button
              type="button"
              className="btn-light"
              onClick={() => navigate("/")}
            >
              {t("viewHome")}
            </button>
          </div>
        </form>
      </div>
      {role === "local" && (
        <section
          className={`w-full rounded-2xl p-5 sm:p-7 ${
            isPremium ? "panel-vip" : "panel"
          }`}
        >
          <div className="flex items-center gap-3">
            <CalendarDays
              className={isPremium ? "text-amber-600" : "text-brand"}
              size={24}
            />
            <div>
              <h2 className="text-xl font-black text-navy">
                {tLocal("availability.title")}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {tLocal("availability.subtitle")}
              </p>
            </div>
          </div>

          {!canManageAvailability && (
            <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm leading-5 text-amber-900">
              {tLocal("availabilityLocked")}
            </p>
          )}

          <div className="mt-5 grid gap-4">
            <label className="text-sm font-bold">
              {tLocal("availability.date")}
              <input
                type="date"
                className="field mt-2"
                min={todayString()}
                value={availabilityDate}
                disabled={!canManageAvailability}
                onChange={(event) => setAvailabilityDate(event.target.value)}
              />
            </label>
            <label className="text-sm font-bold">
              {tLocal("availability.from")}
              <input
                type="time"
                className="field mt-2"
                value={availabilityStartTime}
                disabled={!canManageAvailability}
                onChange={(event) => setAvailabilityStartTime(event.target.value)}
              />
            </label>
            <label className="text-sm font-bold">
              {tLocal("availability.to")}
              <input
                type="time"
                className="field mt-2"
                value={availabilityEndTime}
                disabled={!canManageAvailability}
                onChange={(event) => setAvailabilityEndTime(event.target.value)}
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              className="btn-light"
              disabled={!canManageAvailability || availabilityLoading}
              onClick={addAvailability}
            >
              <CalendarDays size={16} /> {tLocal("availability.add")}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={!canManageAvailability || availabilityLoading}
              onClick={saveAvailability}
            >
              <Save size={16} />
              {availabilityLoading
                ? tLocal("availability.saving")
                : tLocal("availability.save")}
            </button>
          </div>

          {availabilityError && (
            <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">
              {availabilityError}
            </p>
          )}
          {availabilityMessage && (
            <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700" role="status">
              {availabilityMessage}
            </p>
          )}

          <div className="mt-5 space-y-3">
            {availability.length === 0 && (
              <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                {tLocal("availability.empty")}
              </p>
            )}
            {availability.map((slot, index) => (
              <div
                key={`${slot.date}-${slot.startTime}-${index}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
              >
                <div>
                  <p className="font-bold text-navy">{slot.date}</p>
                  <p className="mt-1 flex items-center gap-2 text-sm text-slate-500">
                    <Clock size={15} />
                    {slot.startTime} – {slot.endTime}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-light"
                  disabled={!canManageAvailability || availabilityLoading}
                  onClick={() => {
                    setAvailability((old) =>
                      old.filter((_, slotIndex) => slotIndex !== index),
                    );
                    setAvailabilityDirty(true);
                  }}
                >
                  {tLocal("availability.delete")}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
      </div>
    </div>
  );
}

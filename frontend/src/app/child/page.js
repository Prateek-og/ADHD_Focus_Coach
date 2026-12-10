"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@clerk/nextjs";
import { listChildren, updateChild, createChild, exportChild } from "@/lib/api";
import { useT, LANGUAGES, LANGUAGE_NAMES } from "@/i18n";

function LanguageSelect({ value, onChange, className }) {
  const t = useT();
  return (
    <div className="space-y-1">
      <label className="text-sm font-bold text-text-muted">{t("child.field.language")}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={className}>
        {LANGUAGES.map((l) => <option key={l} value={l} lang={l}>{LANGUAGE_NAMES[l]}</option>)}
      </select>
      <p className="text-xs text-text-muted">{t("child.field.languageHint")}</p>
    </div>
  );
}

function generateChildCredentials(name) {
  const clean = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const username = `${clean || "child"}_${Math.floor(1000 + Math.random() * 9000)}`;
  const password = `ChildPass#2026!_${Math.random().toString(36).substring(2, 7)}`;
  return { username, password };
}

export default function ChildProfilePage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const t = useT();

  const [children, setChildren] = useState([]);
  const [selectedChildId, setSelectedChildId] = useState(null);
  const [formData, setFormData] = useState({
    name: "",
    age: "",
    klass: "",
    description: "",
    language: "en",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [showCreateChild, setShowCreateChild] = useState(false);
  const [newChild, setNewChild] = useState({ name: "", age: 8, klass: "", description: "", language: "en" });
  const [preferences, setPreferences] = useState([]);
  const [createdCredentials, setCreatedCredentials] = useState(null);

  // /child?add=1 (from the empty progress report) opens the add-child form.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("add") === "1") {
      setShowCreateChild(true);
    }
  }, []);

  const fetchPreferences = useCallback(async (childId) => {
    if (!childId) {
      setPreferences([]);
      return;
    }
    try {
      const data = await exportChild(getToken, childId);
      setPreferences(Array.isArray(data?.preference_codes) ? data.preference_codes : []);
    } catch {
      setPreferences([]);
    }
  }, [getToken]);

  useEffect(() => {
    fetchPreferences(selectedChildId);
  }, [selectedChildId, fetchPreferences]);

  const handleCreateChild = async (e) => {
    e.preventDefault();
    if (!newChild.name.trim()) return;
    setSaving(true);
    setStatus("");
    setError("");
    try {
      const credentials = generateChildCredentials(newChild.name.trim());
      await createChild(getToken, {
        name: newChild.name.trim(),
        age: Number(newChild.age) || 8,
        class_name: newChild.klass.trim(),
        description: newChild.description.trim() || null,
        language: newChild.language,
        username: credentials.username,
        password: credentials.password,
      });
      setStatus(t("child.create.done"));
      setCreatedCredentials({ ...credentials, name: newChild.name.trim() });
      setShowCreateChild(false);
      setNewChild({ name: "", age: 8, klass: "", description: "", language: "en" });
      await fetchChildren();
    } catch (err) {
      console.error("Child profile create failed:", err.message);
      setError(t("child.create.failed"));
    } finally {
      setSaving(false);
    }
  };

  // Load children from backend
  const fetchChildren = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    setLoading(true);
    setError("");
    try {
      const data = await listChildren(getToken);
      const items = Array.isArray(data) ? data : data?.items || data?.children || [];
      setChildren(items);

      // Auto-select the first child
      if (items.length > 0 && !selectedChildId) {
        const first = items[0];
        setSelectedChildId(first.id);
        setFormData({
          name: first.name || "",
          age: String(first.age || ""),
          klass: first.class_name || "",
          description: first.description || "",
          language: first.language || "en",
        });
      }
    } catch (e) {
      console.error("Could not load children:", e.message);
      setError(t("child.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, getToken, selectedChildId, t]);

  useEffect(() => {
    fetchChildren();
  }, [fetchChildren]);

  // When user selects a different child
  const selectChild = (child) => {
    setSelectedChildId(child.id);
    setFormData({
      name: child.name || "",
      age: String(child.age || ""),
      klass: child.class_name || "",
      description: child.description || "",
      language: child.language || "en",
    });
    setStatus("");
    setError("");
  };

  const copyCredential = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(t("child.credentials.copied"));
    } catch {
      setStatus("");
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!selectedChildId) return;

    setSaving(true);
    setStatus("");
    setError("");

    try {
      await updateChild(getToken, selectedChildId, {
        name: formData.name.trim(),
        age: Number(formData.age),
        class_name: formData.klass.trim(),
        description: formData.description.trim() || null,
        language: formData.language,
      });
      setStatus(t("child.saved"));
      // Refresh the list
      await fetchChildren();
    } catch (e) {
      console.error("Child profile save failed:", e.message);
      setError(t("child.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  if (!isLoaded) {
    return <div className="p-8 text-center">{t("common.loading")}</div>;
  }

  if (loading) {
    return <div className="p-8 text-center">{t("child.loading")}</div>;
  }

  return (
    <div className="space-y-8 pb-20 md:pb-0">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-4xl md:text-5xl font-extrabold text-text-main">{t("child.title")}</h1>
        <button
          onClick={() => setShowCreateChild(!showCreateChild)}
          className="px-6 py-3 bg-primary text-white font-bold rounded-2xl hover:bg-primary-dark transition-colors shadow-lg shadow-primary/20"
        >
          {showCreateChild ? t("child.close") : t("child.add")}
        </button>
      </header>

      {/* Create Child Modal / Card */}
      {(showCreateChild || children.length === 0) && (
        <div className="glass-card p-8 mb-8 border-2 border-primary/20">
          <h2 className="text-2xl font-extrabold text-text-main mb-2">{t("child.create.heading")}</h2>
          <p className="text-text-muted mb-6">{t("child.create.intro")}</p>
          <form onSubmit={handleCreateChild} className="space-y-4 max-w-xl">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2 space-y-1">
                <label className="text-sm font-bold text-text-muted">{t("child.field.nameRequired")}</label>
                <input
                  type="text"
                  required
                  placeholder={t("child.field.namePlaceholder")}
                  value={newChild.name}
                  onChange={(e) => setNewChild({ ...newChild, name: e.target.value })}
                  className="w-full bg-slate-50 border-2 border-black/10 rounded-2xl p-3 text-lg font-bold focus:border-primary focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-bold text-text-muted">{t("child.field.ageRequired")}</label>
                <input
                  type="number"
                  min="3"
                  max="18"
                  required
                  value={newChild.age}
                  onChange={(e) => setNewChild({ ...newChild, age: e.target.value })}
                  className="w-full bg-slate-50 border-2 border-black/10 rounded-2xl p-3 text-lg font-bold focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-sm font-bold text-text-muted">{t("child.field.class")}</label>
              <input
                type="text"
                required
                placeholder={t("child.field.classPlaceholder")}
                value={newChild.klass}
                onChange={(e) => setNewChild({ ...newChild, klass: e.target.value })}
                className="w-full bg-slate-50 border-2 border-black/10 rounded-2xl p-3 text-lg font-bold focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-sm font-bold text-text-muted">{t("child.field.about")}</label>
              <textarea
                rows={3}
                placeholder={t("child.field.aboutPlaceholder")}
                value={newChild.description}
                onChange={(e) => setNewChild({ ...newChild, description: e.target.value })}
                className="w-full bg-slate-50 border-2 border-black/10 rounded-2xl p-3 text-base focus:border-primary focus:outline-none resize-none"
              />
            </div>

            <LanguageSelect
              value={newChild.language}
              onChange={(language) => setNewChild({ ...newChild, language })}
              className="w-full bg-slate-50 border-2 border-black/10 rounded-2xl p-3 text-lg font-bold focus:border-primary focus:outline-none"
            />

            <button
              type="submit"
              disabled={saving}
              className="px-8 py-4 bg-primary text-white font-extrabold text-lg rounded-2xl hover:bg-primary-dark transition-colors shadow-lg shadow-primary/20 disabled:opacity-50"
            >
              {saving ? t("child.create.submitting") : t("child.create.submit")}
            </button>
          </form>
        </div>
      )}

      {/* Child selector (if multiple) */}
      {children.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {children.map((c) => (
            <button
              key={c.id}
              onClick={() => selectChild(c)}
              className={`px-4 py-2 rounded-xl font-bold transition-colors ${
                c.id === selectedChildId
                  ? "bg-primary text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {c.name || t("progress.childFallback", { id: c.id })}
            </button>
          ))}
        </div>
      )}

      {children.length === 0 && (
        <div className="glass-card p-8 text-center">
          <p className="text-lg text-text-muted">
            {t("child.none")}
          </p>
        </div>
      )}

      {/* Status / Error */}
      {status && (
        <div className="bg-emerald-50 text-emerald-800 p-3 rounded-xl font-bold text-sm">
          {status}
        </div>
      )}
      {error && (
        <div className="bg-red-50 text-red-700 p-3 rounded-xl font-bold text-sm">{error}</div>
      )}

      {selectedChildId && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Edit Form */}
          <div className="glass-card p-8">
            <form onSubmit={handleSave} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-2 space-y-2">
                  <label className="text-sm font-bold text-text-muted ml-1">{t("child.field.name")}</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-slate-50 border-2 border-black/10 rounded-2xl p-4 text-lg font-bold focus:border-primary focus:outline-none transition-colors"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-bold text-text-muted ml-1">{t("child.field.age")}</label>
                  <input
                    type="number"
                    value={formData.age}
                    onChange={(e) => setFormData({ ...formData, age: e.target.value })}
                    className="w-full bg-slate-50 border-2 border-black/10 rounded-2xl p-4 text-lg font-bold focus:border-primary focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold text-text-muted ml-1">{t("child.field.class")}</label>
                <input
                  type="text"
                  value={formData.klass}
                  onChange={(e) => setFormData({ ...formData, klass: e.target.value })}
                  className="w-full bg-slate-50 border-2 border-black/10 rounded-2xl p-4 text-lg font-bold focus:border-primary focus:outline-none transition-colors"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold text-text-muted ml-1">
                  {t("child.field.about")}
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={4}
                  className="w-full bg-slate-50 border-2 border-black/10 rounded-2xl p-4 text-lg focus:border-primary focus:outline-none transition-colors resize-none"
                />
              </div>

              <LanguageSelect
                value={formData.language}
                onChange={(language) => setFormData({ ...formData, language })}
                className="w-full bg-slate-50 border-2 border-black/10 rounded-2xl p-3 text-lg font-bold focus:border-primary focus:outline-none"
              />

              <button
                type="submit"
                disabled={saving}
                className="px-8 py-4 bg-primary text-white font-heading font-extrabold text-lg rounded-2xl hover:bg-primary-dark transition-colors shadow-lg shadow-primary/20 disabled:opacity-50"
              >
                {saving ? t("common.saving") : t("child.save")}
              </button>
            </form>
          </div>

          {/* AI Learned Preferences */}
          <div className="glass-card p-8 h-fit">
            <h2 className="text-2xl font-extrabold mb-6">{t("child.learned.title")}</h2>

            <div className="flex flex-wrap gap-3 mb-6">
              {preferences.map((code) => (
                <div
                  key={code}
                  className="flex items-center gap-2 px-4 py-2 bg-purple-100 text-purple-800 rounded-full font-bold"
                >
                  {t(`feedback.helped_by.${code}`)}
                </div>
              ))}
              {preferences.length === 0 && (
                <span className="text-sm text-text-muted">
                  {t("child.learned.none")}
                </span>
              )}
            </div>

            <p className="text-sm text-text-muted leading-relaxed">
              {t("child.learned.hint")}
            </p>
          </div>
        </div>
      )}

      {createdCredentials && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl p-8 max-w-md w-full text-center">
            <h2 className="text-2xl font-extrabold mb-2">{t("child.credentials.heading", { name: createdCredentials.name })}</h2>
            <p className="text-text-muted mb-6 text-sm">
              {t("child.credentials.intro")}
            </p>
            <div className="space-y-3 text-left mb-6">
              <div>
                <div className="text-xs font-bold text-text-muted mb-1">{t("child.credentials.username")}</div>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={createdCredentials.username}
                    className="flex-1 bg-slate-50 border-2 border-black/10 rounded-xl p-3 font-mono text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => copyCredential(createdCredentials.username)}
                    className="px-3 py-2 bg-slate-100 rounded-xl font-bold text-sm"
                  >
                    {t("child.credentials.copy")}
                  </button>
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-text-muted mb-1">{t("child.credentials.password")}</div>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={createdCredentials.password}
                    className="flex-1 bg-slate-50 border-2 border-black/10 rounded-xl p-3 font-mono text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => copyCredential(createdCredentials.password)}
                    className="px-3 py-2 bg-slate-100 rounded-xl font-bold text-sm"
                  >
                    {t("child.credentials.copy")}
                  </button>
                </div>
              </div>
            </div>
            <button
              onClick={() => setCreatedCredentials(null)}
              className="px-8 py-4 bg-primary text-white font-extrabold text-lg rounded-2xl w-full"
            >
              {t("child.credentials.ok")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

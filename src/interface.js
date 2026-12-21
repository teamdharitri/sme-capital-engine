import { getLanguage, setLanguage, onLanguageChange, translatePage, t, setText } from "./i18n.js";

const views = new Set(["home", "ledger", "profile", "loans", "assistant"]);
function applyView(moveFocus = false) {
  const view = window.location.hash.slice(1);
  const selected = views.has(view) ? view : "home";
  document.querySelectorAll("[data-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.panel !== selected;
  });
  document.querySelectorAll("[data-view]").forEach((link) => {
    const active = link.dataset.view === selected;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.body.dataset.currentView = selected;
  if (moveFocus) {
    window.scrollTo({ top: 0, behavior: "instant" });
    document.getElementById("mainContent").focus({ preventScroll: true });
  }
}
export function openView(view) {
  if (!views.has(view)) return;
  if (window.location.hash !== `#${view}`) window.location.hash = `#${view}`;
  applyView(false);
}
export function initInterface(refresh) {
  const updateLanguageControls = () => {
    const language = getLanguage();
    document.getElementById("languageBn").classList.toggle("selected", language === "bn");
    document.getElementById("languageEn").classList.toggle("selected", language === "en");
    document.getElementById("languageToggle").setAttribute("aria-label",
      language === "bn" ? "Switch to English" : "বাংলায় পরিবর্তন করুন");
    document.getElementById("lang").value = language;
    document.getElementById("transactionVoiceLanguage").value = language === "bn" ? "bn-BD" : "en-US";
    document.getElementById("chatVoiceLanguage").value = language === "bn" ? "bn-BD" : "en-US";
    document.querySelectorAll(".step-number").forEach((el, index) => {
      el.textContent = (index + 1).toLocaleString(language === "bn" ? "bn-BD" : "en-BD");
    });
  };
  translatePage();
  updateLanguageControls();
  applyView();
  window.addEventListener("hashchange", () => applyView(true));
  document.querySelectorAll(".skip-link").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      document.getElementById("mainContent").focus();
    });
  });
  onLanguageChange(() => {
    updateLanguageControls();
    refresh();
    setText(document.getElementById("languageNotice"),
      "Language changed. Existing AI answers stay in their original language; new answers use your selected answer language.");
  });
  document.getElementById("languageToggle").addEventListener("click", () => {
    setLanguage(getLanguage() === "bn" ? "en" : "bn");
  });
  document.querySelectorAll("[data-question]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = document.getElementById("chatQuestion");
      input.value = t(button.dataset.question);
      input.focus();
    });
  });
}

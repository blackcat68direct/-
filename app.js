/**
 * Предложка РКБК — frontend logic
 */

(function () {
  "use strict";

  // State
  let currentUser = null;
  let selectedChannel = null;

  // DOM
  const $ = (sel) => document.querySelector(sel);
  const channelsSection = $("#channelsSection");
  const modalOverlay = $("#modalOverlay");
  const modalClose = $("#modalClose");
  const modalEmoji = $("#modalEmoji");
  const modalTitle = $("#modalTitle");
  const channelInput = $("#channelInput");
  const proposalForm = $("#proposalForm");
  const formError = $("#formError");
  const btnSubmit = $("#btnSubmit");
  const successScreen = $("#successScreen");
  const btnAgain = $("#btnAgain");
  const userBadge = $("#userBadge");
  const userPhoto = $("#userPhoto");
  const userName = $("#userName");
  const btnLogout = $("#btnLogout");
  const telegramLoginContainer = $("#telegramLoginContainer");
  const toast = $("#toast");
  const toastText = $("#toastText");
  const durationInput = $("#durationInput");
  const durationBtns = document.querySelectorAll(".duration-btn");

  // ===== Telegram Auth =====
  function onTelegramAuth(user) {
    // Send to backend for verification + session
    fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(user),
      credentials: "same-origin",
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.ok) {
          currentUser = data.user;
          updateAuthUI();
          showToast("Успешный вход через Telegram!");
        } else {
          showToast(data.error || "Ошибка авторизации");
        }
      })
      .catch(() => showToast("Ошибка сети при авторизации"));
  }

  // Expose for Telegram widget callback
  window.onTelegramAuth = onTelegramAuth;

  function renderTelegramWidget() {
    if (!window.BOT_USERNAME) return;
    telegramLoginContainer.innerHTML = "";
    // Create script widget
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.setAttribute("data-telegram-login", window.BOT_USERNAME);
    script.setAttribute("data-size", "medium");
    script.setAttribute("data-radius", "8");
    script.setAttribute("data-onauth", "onTelegramAuth(user)");
    script.setAttribute("data-request-access", "write");
    script.async = true;
    telegramLoginContainer.appendChild(script);
  }

  function updateAuthUI() {
    if (currentUser) {
      telegramLoginContainer.classList.add("hidden");
      userBadge.classList.remove("hidden");
      userName.textContent = currentUser.username
        ? "@" + currentUser.username.replace(/^@/, "")
        : currentUser.first_name || "Пользователь";
      if (currentUser.photo_url) {
        userPhoto.src = currentUser.photo_url;
        userPhoto.style.display = "block";
      } else {
        userPhoto.style.display = "none";
      }
    } else {
      userBadge.classList.add("hidden");
      telegramLoginContainer.classList.remove("hidden");
      renderTelegramWidget();
    }
  }

  function checkSession() {
    fetch("/api/me", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((data) => {
        if (data.ok) {
          currentUser = data.user;
        }
        updateAuthUI();
      })
      .catch(() => updateAuthUI());
  }

  btnLogout.addEventListener("click", () => {
    fetch("/api/logout", { method: "POST", credentials: "same-origin" })
      .then(() => {
        currentUser = null;
        updateAuthUI();
        showToast("Вы вышли из аккаунта");
      });
  });

  // ===== Channel cards =====
  channelsSection.addEventListener("click", (e) => {
    const card = e.target.closest(".channel-card");
    if (!card) return;
    openForm(card.dataset.channel);
  });

  channelsSection.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      const card = e.target.closest(".channel-card");
      if (card) {
        e.preventDefault();
        openForm(card.dataset.channel);
      }
    }
  });

  function openForm(channel) {
    if (!currentUser) {
      showToast("Сначала войди через Telegram");
      // Scroll to top / highlight login
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    selectedChannel = channel;
    channelInput.value = channel;

    if (channel.includes("Рыжий")) {
      modalEmoji.textContent = "🐈";
      modalTitle.textContent = "Рыжий Кот 68";
      document.documentElement.style.setProperty("--accent-modal", "#ff6b00");
    } else {
      modalEmoji.textContent = "🐈‍⬛";
      modalTitle.textContent = "Чёрный Кот 68";
      document.documentElement.style.setProperty("--accent-modal", "#e63946");
    }

    // Reset form
    proposalForm.reset();
    durationBtns.forEach((b) => b.classList.remove("active"));
    formError.classList.add("hidden");
    proposalForm.classList.remove("hidden");
    successScreen.classList.add("hidden");
    btnSubmit.disabled = false;
    btnSubmit.querySelector(".btn-text").classList.remove("hidden");
    btnSubmit.querySelector(".btn-loader").classList.add("hidden");

    modalOverlay.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    modalOverlay.classList.add("hidden");
    document.body.style.overflow = "";
  }

  modalClose.addEventListener("click", closeModal);
  modalOverlay.addEventListener("click", (e) => {
    if (e.target === modalOverlay) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modalOverlay.classList.contains("hidden")) {
      closeModal();
    }
  });

  // Duration buttons
  durationBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      durationBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      durationInput.value = btn.dataset.value;
    });
  });

  // ===== Submit =====
  proposalForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    formError.classList.add("hidden");

    const game = $("#gameInput").value.trim();
    const idea = $("#ideaInput").value.trim();
    const duration = durationInput.value.trim();

    if (!game || !idea || !duration) {
      showFormError("Заполни все обязательные поля");
      return;
    }

    btnSubmit.disabled = true;
    btnSubmit.querySelector(".btn-text").classList.add("hidden");
    btnSubmit.querySelector(".btn-loader").classList.remove("hidden");

    try {
      const resp = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          channel: selectedChannel,
          game,
          idea,
          duration,
        }),
      });
      const data = await resp.json();

      if (data.ok) {
        proposalForm.classList.add("hidden");
        successScreen.classList.remove("hidden");
      } else {
        showFormError(data.error || "Ошибка отправки");
        btnSubmit.disabled = false;
        btnSubmit.querySelector(".btn-text").classList.remove("hidden");
        btnSubmit.querySelector(".btn-loader").classList.add("hidden");
      }
    } catch (err) {
      showFormError("Ошибка сети. Попробуй ещё раз.");
      btnSubmit.disabled = false;
      btnSubmit.querySelector(".btn-text").classList.remove("hidden");
      btnSubmit.querySelector(".btn-loader").classList.add("hidden");
    }
  });

  btnAgain.addEventListener("click", () => {
    successScreen.classList.add("hidden");
    proposalForm.classList.remove("hidden");
    proposalForm.reset();
    durationBtns.forEach((b) => b.classList.remove("active"));
    btnSubmit.disabled = false;
    btnSubmit.querySelector(".btn-text").classList.remove("hidden");
    btnSubmit.querySelector(".btn-loader").classList.add("hidden");
  });

  function showFormError(msg) {
    formError.textContent = msg;
    formError.classList.remove("hidden");
  }

  function showToast(msg) {
    toastText.textContent = msg;
    toast.classList.remove("hidden");
    setTimeout(() => toast.classList.add("hidden"), 3200);
  }

  // Init
  checkSession();
})();

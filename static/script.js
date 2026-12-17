"use strict";

/* GlowQueue: ek script, dono pages ke liye.
   Client ka naam hamesha textContent se likha jata hai, innerHTML se kabhi nahi. */

const REFRESH_MS = 10000;
const $ = (id) => document.getElementById(id);

/* ---------- Madadgar functions ---------- */

function formatMinutes(total) {
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return mins === 0 ? `${hours} h` : `${hours} h ${mins} min`;
}

function formatPrice(price) {
  return `Rs ${price.toLocaleString("en-PK")}`;
}

function showError(message) {
  const box = $("error");
  box.textContent = message;
  box.hidden = false;
}

function clearError() {
  const box = $("error");
  box.textContent = "";
  box.hidden = true;
}

/* FastAPI error {"detail": "text"} ya {"detail": [{"msg": "..."}]} bhejta hai */
function messageFromDetail(detail) {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((item) => String(item.msg || "").replace(/^Value error, /, ""))
      .filter(Boolean)
      .join(" ");
  }
  return "";
}

async function api(path, options) {
  let response;
  try {
    response = await fetch(path, options);
  } catch (err) {
    throw new Error("Cannot reach the server. Check your connection and try again.");
  }

  if (!response.ok) {
    let message = `Something went wrong (error ${response.status}).`;
    try {
      const body = await response.json();
      message = messageFromDetail(body.detail) || message;
    } catch (err) {
      /* default message rehne do */
    }
    throw new Error(message);
  }
  return response.json();
}

/* ---------- Client page ---------- */

function initClientPage() {
  const form = $("token-form");
  const nameInput = $("client-name");
  const submitBtn = $("submit-btn");
  const requestCard = $("request-card");
  const ticketCard = $("ticket-card");
  let services = [];

  function renderServices() {
    const list = $("service-list");
    list.replaceChildren();

    services.forEach((service) => {
      const label = document.createElement("label");
      label.className = "service";

      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "service";
      radio.value = String(service.id);

      const body = document.createElement("span");
      body.className = "service-body";

      const text = document.createElement("span");
      text.className = "service-text";

      const name = document.createElement("span");
      name.className = "service-name";
      name.textContent = service.name;

      const minutes = document.createElement("span");
      minutes.className = "service-minutes";
      minutes.textContent = formatMinutes(service.minutes);

      const price = document.createElement("span");
      price.className = "service-price";
      price.textContent = formatPrice(service.price);

      text.append(name, minutes);
      body.append(text, price);
      label.append(radio, body);
      list.append(label);
    });
  }

  async function loadServices() {
    try {
      services = await api("/services");
      renderServices();
    } catch (err) {
      $("service-list").textContent = "";
      showError(err.message);
    }
  }

  function showTicket(result, service, clientName) {
    $("ticket-number").textContent = `#${result.token}`;
    $("ticket-name").textContent = clientName;
    $("ticket-wait").textContent =
      result.wait_minutes === 0 ? "No wait" : `About ${formatMinutes(result.wait_minutes)}`;
    $("ticket-service").textContent =
      result.wait_minutes === 0
        ? `You are next for ${service.name}.`
        : `Then your ${service.name} (${formatMinutes(service.minutes)}).`;

    requestCard.hidden = true;
    ticketCard.hidden = false;
    $("ticket-number").focus();
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearError();

    const clientName = nameInput.value.trim();
    nameInput.value = clientName;
    if (!clientName) {
      showError("Please enter your name.");
      nameInput.focus();
      return;
    }

    const chosen = form.querySelector('input[name="service"]:checked');
    if (!chosen) {
      showError("Please choose a service.");
      return;
    }
    const service = services.find((s) => String(s.id) === chosen.value);

    submitBtn.disabled = true;
    try {
      const result = await api("/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client_name: clientName, service_id: service.id }),
      });
      showTicket(result, service, clientName);
    } catch (err) {
      showError(err.message);
    } finally {
      submitBtn.disabled = false;
    }
  });

  $("new-token").addEventListener("click", () => {
    form.reset();
    clearError();
    ticketCard.hidden = true;
    requestCard.hidden = false;
    nameInput.focus();
  });

  loadServices();
}

/* ---------- Staff page ---------- */

function initStaffPage() {
  const list = $("queue-list");

  function renderQueue(queue) {
    list.replaceChildren();

    if (queue.length === 0) {
      const empty = document.createElement("li");
      empty.className = "queue-empty";
      empty.textContent = "No one is waiting right now.";
      list.append(empty);
      $("summary").textContent = "The queue is empty.";
      return;
    }

    const totalMinutes = queue.reduce((sum, item) => sum + item.minutes, 0);
    const noun = queue.length === 1 ? "client" : "clients";
    $("summary").textContent =
      `${queue.length} ${noun} waiting, ${formatMinutes(totalMinutes)} of work in total.`;

    queue.forEach((item) => {
      const row = document.createElement("li");
      row.className = "queue-item";

      const token = document.createElement("span");
      token.className = "queue-token";
      token.textContent = `#${item.token}`;

      const info = document.createElement("div");
      info.className = "queue-info";

      const name = document.createElement("p");
      name.className = "queue-name";
      name.textContent = item.client_name;

      const service = document.createElement("p");
      service.className = "queue-service";
      service.textContent = `${item.service}, ${formatMinutes(item.minutes)}`;

      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-small";
      button.textContent = "Done";
      button.setAttribute("aria-label", `Mark token ${item.token} as done`);
      button.addEventListener("click", () => markDone(item.token, button));

      info.append(name, service);
      row.append(token, info, button);
      list.append(row);
    });
  }

  async function loadQueue() {
    try {
      const queue = await api("/queue");
      clearError();
      renderQueue(queue);
      $("updated").textContent =
        `Last updated ${new Date().toLocaleTimeString()}. Refreshes every 10 seconds.`;
    } catch (err) {
      showError(err.message);
    }
  }

  async function markDone(tokenId, button) {
    button.disabled = true;
    try {
      await api(`/tokens/${tokenId}`, { method: "PATCH" });
      await loadQueue();
    } catch (err) {
      showError(err.message);
      button.disabled = false;
      loadQueue();
    }
  }

  loadQueue();
  setInterval(loadQueue, REFRESH_MS);
}

/* ---------- Start ---------- */

const page = document.body.dataset.page;
if (page === "client") initClientPage();
if (page === "staff") initStaffPage();

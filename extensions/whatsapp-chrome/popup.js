const phoneInput = document.getElementById("phone");
const messageInput = document.getElementById("message");
const status = document.getElementById("status");
const button = document.getElementById("open-chat");

chrome.storage.local.get(["lastPhone", "lastMessage"], (saved) => {
  if (saved.lastPhone) phoneInput.value = saved.lastPhone;
  if (saved.lastMessage) messageInput.value = saved.lastMessage;
});

button.addEventListener("click", async () => {
  const phone = phoneInput.value.replace(/\D/g, "");
  const message = messageInput.value.trim();

  if (phone.length < 10 || phone.length > 13) {
    status.textContent = "Informe DDD e número com código do país, se necessário.";
    status.style.color = "#ffb4ab";
    return;
  }
  if (!message || message.length > 1500) {
    status.textContent = "Digite uma mensagem válida (até 1.500 caracteres).";
    status.style.color = "#ffb4ab";
    return;
  }

  const normalizedPhone = phone.startsWith("55") ? phone : `55${phone}`;
  await chrome.storage.local.set({ lastPhone: phone, lastMessage: message });
  const url = `https://web.whatsapp.com/send?phone=${encodeURIComponent(normalizedPhone)}&text=${encodeURIComponent(message)}`;
  await chrome.tabs.create({ url });
  status.textContent = "Conversa aberta. Confira o destinatário e envie manualmente.";
  status.style.color = "#b7e4c7";
});

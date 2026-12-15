const form = document.querySelector("#access");
const button = form.querySelector("button");
const error = form.querySelector(".error");
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const { password, confirmation } = form.elements;
  error.textContent = "";
  if (password.value !== confirmation.value) {
    error.textContent = "두 비밀번호가 일치하지 않아요.";
    confirmation.focus();
    return;
  }
  button.disabled = true;
  try {
    const result = await fetch("/setup", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: password.value }),
    });
    const data = await result.json();
    if (!result.ok) throw new Error(data.error);
    location.replace("http://127.0.0.1:4321/manage/");
  } catch (err) {
    error.textContent = err.message;
    button.disabled = false;
  }
});

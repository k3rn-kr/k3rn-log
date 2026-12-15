const form = document.querySelector("#access");
const button = form.querySelector("button");
const error = form.querySelector(".error");
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  error.textContent = "";
  button.disabled = true;
  try {
    const result = await fetch("/api/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "k3rn", password: form.elements.password.value }),
    });
    const data = await result.json();
    if (!result.ok) throw new Error(data.error);
    location.reload();
  } catch (err) {
    error.textContent = err.message;
    button.disabled = false;
  }
});

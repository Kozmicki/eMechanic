$('.footer-year').textContent = new Date().getFullYear();

$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const errorBox = form.querySelector('.form-error');
  const button = form.querySelector('button');
  errorBox.hidden = true;
  button.disabled = true;
  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Prijava nije uspjela.');
    location.replace('/');
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
    button.disabled = false;
  }
});

function $(selector) {
  return document.querySelector(selector);
}

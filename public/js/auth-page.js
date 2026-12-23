import { api } from './api.js';

const authMessage = document.getElementById('authMessage');
const navAuthStatus = document.getElementById('navAuthStatus');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const tabButtons = document.querySelectorAll('[data-auth-tab]');

function showAlert(text, type = 'info') {
  authMessage.textContent = text;
  authMessage.className = `alert-banner alert-${type}`;
  authMessage.classList.remove('hidden');
}

function clearAlert() {
  authMessage.classList.add('hidden');
}

function setMode(mode) {
  clearAlert();
  tabButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.authTab === mode);
  });
  loginForm.classList.toggle('hidden', mode !== 'login');
  registerForm.classList.toggle('hidden', mode !== 'register');
}

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => setMode(btn.dataset.authTab));
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  const btn = document.getElementById('loginSubmitBtn');
  btn.disabled = true;
  btn.textContent = 'Signing in...';

  try {
    const username = document.getElementById('loginUsername').value.trim();
    const password = document.getElementById('loginPassword').value;
    await api.login({ username, password });
    window.location.href = '/dashboard';
  } catch (err) {
    showAlert(err.message || 'Unable to sign in.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sign In to GoalMate';
  }
});

registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();

  const name = document.getElementById('registerName').value.trim();
  const username = document.getElementById('registerUsername').value.trim();
  const password = document.getElementById('registerPassword').value;
  const confirmPassword = document.getElementById('registerConfirmPassword').value;

  if (password !== confirmPassword) {
    showAlert('Passwords do not match.', 'error');
    return;
  }

  const btn = document.getElementById('registerSubmitBtn');
  btn.disabled = true;
  btn.textContent = 'Creating account...';

  try {
    await api.register({
      username,
      password,
      ...(name ? { name } : {}),
    });
    window.location.href = '/dashboard';
  } catch (err) {
    showAlert(err.message || 'Unable to create account.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Create Account';
  }
});

// Redirect immediately if a valid session cookie already exists
(async () => {
  try {
    const res = await api.getAuthMe();
    if (res?.user) {
      navAuthStatus.classList.remove('hidden');
      window.location.href = '/dashboard';
    }
  } catch {
    // Not signed in yet — stay on sign-in page
  }
})();

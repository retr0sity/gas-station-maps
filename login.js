// The two windows of the start page, and the login
document.querySelectorAll('[data-open]').forEach((b) => { b.onclick = () => document.getElementById(b.dataset.open).showModal(); });
document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
document.querySelectorAll('dialog').forEach((dialog) => { dialog.onclick = (event) => { if (event.target === dialog) dialog.close(); }; });

// The test accounts of the sample data
document.querySelectorAll('[data-demo]').forEach((b) => {
  b.onclick = () => {
    $('#username').val('user' + b.dataset.demo);
    $('#password').val('pass' + b.dataset.demo);
    $('#login-form').trigger('submit');
  };
});

$('#login-form').on('submit', async (event) => {
  event.preventDefault();
  $('#login-error').text('');
  try {
    const { token, payload } = await $.post(API + '/login', $('#login-form').serialize());
    localStorage.setItem('token', token);
    location.href = `${payload.isGasStationOwner ? 'maps_idioktitis' : 'maps_pelatis'}.html?username=${encodeURIComponent(payload.username)}`;
  } catch (xhr) {
    $('#login-error').text(errorMessage(xhr));
  }
});

// The address of the REST API. On your own computer it is the one that "npm run dev" starts in the folder worker.
const API = ['localhost', '127.0.0.1'].includes(location.hostname)
    ? 'http://127.0.0.1:8787'
    : 'https://gas-station-maps.CHANGE-ME.workers.dev';

// The API wants to know who is asking before it shows orders or changes something
$.ajaxPrefilter(function(options, original, xhr) {
    const token = localStorage.getItem('token');
    const isPrivate = options.type !== 'GET' || options.url.startsWith(API + '/orders/');
    if (token && isPrivate) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
});

// The login lasts one day
$(document).ajaxError(function(event, xhr, options) {
    if (xhr.status === 401 && !options.url.endsWith('/login')) {
        alert(errorMessage(xhr));
        window.location.href = 'index.html';
    }
});

function errorMessage(xhr) {
    return xhr.responseJSON?.message ?? 'Ο διακομιστής δεν απαντά. Δοκιμάστε ξανά αργότερα.';
}

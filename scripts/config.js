const CONFIG = {
    API_URL: 'https://api-dev.amulock.com/api/v1' 
};

// "/counter/c_abc123" -> "c_abc123"
function getCounterToken() {
    const parts = location.pathname.split("/").filter(Boolean);
    const i = parts.indexOf("counter");
    if (i !== -1 && parts[i + 1]) return decodeURIComponent(parts[i + 1]);

    // for testing on Live Server: localhost:5500/index.html?counter=c_abc123
    return new URLSearchParams(location.search).get("counter");
}

const COUNTER_TOKEN = getCounterToken();
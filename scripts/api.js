// when the app is loading
async function getVenueInfo(counterToken) {
    const url = `${CONFIG.API_URL}/guest/counters/${encodeURIComponent(counterToken)}`;
    console.log("Calling: ", url);

     const response = await fetch(url, {
        method: "GET",
        headers: { "ngrok-skip-browser-warning": "true" },
    });

    if (!response.ok) {
        throw new Error("Request failed: " + response.status);
    }
    return response.json();
}

// when submit-btn is clicked
async function sendContact(contactType, contact, counterToken) {
    const url = `${CONFIG.API_URL}/guest/claims`;
    console.log("Calling:", url);

    const response = await fetch(url, {
        method: "POST",
        headers: { 
            "Content-Type": "application/json",
            "ngrok-skip-browser-warning": "true",
         },
        body: JSON.stringify({
            contactType: contactType,
            contact: contact,
            counterToken: counterToken,
        }),
    });

    if (!response.ok) {
        console.log("Muffin me kreatakia sti miti");
        throw new Error("Request failed: " + response.status);
    }
    return response.json();
}
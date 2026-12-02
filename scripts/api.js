// when the app is loading
async function getVenueInfo(counterToken) {
    const url = `${CONFIG.API_URL}/guest/venues/${encodeURIComponent(counterToken)}`;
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
async function sendContact(contactType, contact, venueToken) {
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
            venueToken: venueToken,
        }),
    });

    if (!response.ok) {
        throw new Error("Request failed: " + response.status);
    }
    return response.json();
}
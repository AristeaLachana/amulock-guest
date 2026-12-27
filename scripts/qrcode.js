const input = document.getElementById("info");
const button = document.getElementById("generate-btn");
const qr = document.getElementById("qrcode");

button.addEventListener('click', () => {
    const url = input.value.trim();

    // Clear previous QR code
    qr.innerHTML = '';

    new QRCode(qr, {
        text: url,
        width: 128,
        height: 128,
        colorDark: "#000000",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H
    });
})

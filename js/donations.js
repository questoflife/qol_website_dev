// Development checkout configuration. These values are public.
const developmentDonations = {
    workerUrl: "https://qol-donations.questoflifeorg.workers.dev",
    siteKey: "0x4AAAAAAGc_CzwgY8nN6ac6",
};
const turnstileWaitMs = 15000;
const securityCheckExpired = Symbol();
let turnstileLoading;
function loadTurnstile() {
    if (window.turnstile) return window.turnstile;
    if (!turnstileLoading) {
        turnstileLoading = new Promise(function (resolve, reject) {
            const script = document.createElement("script");
            script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
            function fail() {
                clearTimeout(loadTimer);
                script.remove();
                reject();
            }
            // Release the shared script load so the next attempt can retry it.
            const loadTimer = setTimeout(fail, turnstileWaitMs);
            script.onload = function () {
                clearTimeout(loadTimer);
                resolve(window.turnstile);
            };
            script.onerror = fail;
            document.head.append(script);
        }).finally(function () {
            turnstileLoading = undefined;
        });
    }
    return turnstileLoading;
}

// Render a fresh challenge for this button and remove it once the attempt ends.
async function getDonationToken(controls, status) {
    const container = controls.querySelector(".donation-turnstile");
    const loading = loadTurnstile();
    let turnstile;
    let widget;
    let timer;
    let active = true;
    try {
        return await new Promise(function (resolve, reject) {
            timer = setTimeout(reject, turnstileWaitMs);
            Promise.resolve(loading).then(function (api) {
                if (!active) return;
                turnstile = api;
                const expire = () => reject(securityCheckExpired);
                widget = turnstile.render(container, {
                    sitekey: developmentDonations.siteKey,
                    action: controls.dataset.turnstileAction,
                    appearance: "interaction-only",
                    size: container.clientWidth >= 300 ? "normal" : "compact",
                    "response-field": false,
                    retry: "never",
                    "refresh-timeout": "never",
                    "before-interactive-callback": function () {
                        if (!active) return;
                        clearTimeout(timer);
                        status.textContent = "Please complete the Cloudflare security check below.";
                    },
                    callback: resolve,
                    "error-callback": reject,
                    "expired-callback": expire,
                    "timeout-callback": expire,
                    "unsupported-callback": reject,
                });
                if (!widget) reject();
            }).catch(reject);
        });
    } finally {
        active = false;
        clearTimeout(timer);
        if (widget) turnstile.remove(widget);
    }
}

// Use Bootstrap's spinner for background steps. The status text carries the message.
function showDonationProgress(status, message) {
    const spinner = document.createElement("span");
    spinner.className = "spinner-border spinner-border-sm me-2 donation-spinner";
    spinner.setAttribute("aria-hidden", "true");
    status.replaceChildren(spinner, message);
}

// Both Worker modes share the same request. Only Stripe Checkout can redirect the page.
async function submitDonation(controls, amountPence, status) {
    showDonationProgress(status, "Running a security check with Cloudflare…");
    const turnstileToken = await getDonationToken(controls, status);
    showDonationProgress(status, "Preparing your donation…");
    const response = await fetch(developmentDonations.workerUrl + controls.dataset.donationPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountPence: Number(amountPence), turnstileToken }),
        // Allow for the Worker's two sequential 10-second calls and the browser round trip.
        signal: AbortSignal.timeout(25000),
    });
    if (response.status === 429) {
        status.textContent = "Too many attempts. Please wait before trying again.";
        return;
    }
    if (response.status === 503) {
        status.textContent = "Online donations are temporarily unavailable. Please try again later.";
        return;
    }
    if (response.status === 403) {
        const result = await response.json().catch(() => null);
        if (result?.error === "verification_failed") {
            status.textContent = "Cloudflare couldn’t verify your request. Please try again.";
            return;
        }
    }
    if (response.status !== 200) throw new Error("Donation request failed");

    const result = await response.json();
    if (result?.verified === true) {
        status.textContent = "Verification passed. No payment was started.";
        return;
    }
    if (typeof result?.checkoutUrl === "string") {
        const checkout = new URL(result.checkoutUrl);
        if (checkout.origin === "https://checkout.stripe.com" && !checkout.username && !checkout.password) {
            showDonationProgress(status, "Opening Stripe’s secure checkout…");
            window.location.assign(checkout.href);
            return true;
        }
    }
    throw new Error("Unexpected donation response");
}

// Show the Checkout return message once, then clear it from the URL when dismissed.
const donationReturnUrl = new URL(window.location.href);
const donationReturn = donationReturnUrl.searchParams.get("donation");
if (donationReturn === "success" || donationReturn === "cancelled") {
    const dialog = document.getElementById("donation-return-dialog");
    document.getElementById("donation-return-title").textContent = donationReturn === "success"
        ? "Thank you for supporting Quest of Life!"
        : "Checkout was cancelled";
    dialog.addEventListener("close", function () {
        donationReturnUrl.searchParams.delete("donation");
        window.history.replaceState(window.history.state, "", donationReturnUrl);
    }, { once: true });
    // The Support page reveals the body on DOMContentLoaded, before the dialog can set focus.
    document.addEventListener("DOMContentLoaded", () => dialog.showModal(), { once: true });
}

// Only one donation form can submit at a time.
let pendingDonation = null;
let openingCheckout = false;
const refreshDonationControls = [];

function setPendingDonation(controls) {
    pendingDonation = controls;
    refreshDonationControls.forEach(refresh => refresh());
}

// The browser can restore the locked page when the donor goes back from Stripe.
window.addEventListener("pageshow", function (event) {
    if (event.persisted && openingCheckout) {
        openingCheckout = false;
        pendingDonation.querySelector(".donation-status").textContent = "";
        setPendingDonation(null);
    }
});

// Connect each donation field to the limits set in the page. Show feedback
// and enable Donate when the current amount is within those limits.
document.querySelectorAll(".donation-controls").forEach(function (controls) {
    const input = controls.querySelector("input");
    const button = controls.querySelector("button");
    const error = controls.querySelector(".donation-error");
    const status = controls.querySelector(".donation-status");
    const minimum = BigInt(input.dataset.minPence);
    const maximum = BigInt(input.dataset.maxPence);
    let amountIsValid = false;

    function refreshControls() {
        button.disabled = pendingDonation !== null || !amountIsValid;
        input.readOnly = pendingDonation === controls;
    }
    refreshDonationControls.push(refreshControls);

    function pounds(pence) {
        return "£" + pence / 100n + "." + String(pence % 100n).padStart(2, "0");
    }

    // Check the current amount and give feedback from a rejected paste priority.
    function validate(editError = "") {
        const amount = currencyInputPence(input);
        let message = "";
        if (amount === null) {
            message = "Enter a valid amount";
        } else if (amount < minimum) {
            message = "Minimum " + pounds(minimum);
        } else if (amount > maximum) {
            message = "Maximum " + pounds(maximum);
        }

        amountIsValid = !message;
        refreshControls();
        error.textContent = editError || message;
        if (!editError && amount !== null && amount > maximum) {
            const contact = document.createElement("a");
            contact.href = "mailto:admin@questoflife.org";
            contact.textContent = "admin@questoflife.org";
            error.append(". For larger donations, email ", contact);
        }
        error.hidden = !error.textContent;
        if (!message) {
            input.removeAttribute("aria-invalid");
        } else {
            input.setAttribute("aria-invalid", "true");
        }
        return message ? null : amount;
    }

    // Recheck after the editor finishes so validation sees the final amount.
    attachCurrencyInput(input, function (message) {
        status.textContent = "";
        validate(message);
    });
    controls.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (pendingDonation) return;
        const amount = validate();
        if (amount === null) return;

        const focusBeforeSubmit = document.activeElement;
        setPendingDonation(controls);
        try {
            openingCheckout = await submitDonation(controls, amount, status) === true;
        } catch (error) {
            status.textContent = error === securityCheckExpired
                ? "The Cloudflare security check expired. Click Donate to start a new check."
                : "Couldn’t start the donation. Please try again.";
        } finally {
            if (!openingCheckout) {
                setPendingDonation(null);
                // Removing the challenge can leave keyboard focus on the page body.
                if (document.activeElement === document.body) {
                    const focusTarget = controls.contains(focusBeforeSubmit) ? focusBeforeSubmit : button;
                    focusTarget.focus({ preventScroll: true });
                }
            }
        }
    });
    validate();
});

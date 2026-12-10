// Turn a regular text field into a GBP amount field. Let the browser handle
// ordinary edits and use the same formatting rules for typing, drops, and paste.
// Paste replaces the whole amount. The donation script sets the payment limits.
function attachCurrencyInput(input, onEdit) {
    const maxLength = input.maxLength;
    let previous = input.value;

    // Treat paste as a new amount and check it before changing the field.
    input.addEventListener("paste", function (event) {
        if (input.readOnly) return;
        event.preventDefault();
        const text = event.clipboardData.getData("text/plain");
        if (text.length > maxLength) {
            onEdit("Enter an amount with " + maxLength + " characters or fewer");
            return;
        }
        applyAmount(text);
    });

    // Read the browser's edit and handle the one deletion that needs the old amount.
    function normalize(event) {
        // Let input methods finish building text before we change it.
        if (event.isComposing) return;

        let value = input.value;
        let cursor = input.selectionStart;
        const oldPoint = previous.indexOf(".");

        // If the user deleted just the point, delete the digit to its left instead.
        if (event.inputType?.startsWith("delete") && oldPoint > 0 &&
            value === previous.slice(0, oldPoint) + previous.slice(oldPoint + 1)) {
            cursor = oldPoint - 1;
            value = previous.slice(0, cursor) + previous.slice(oldPoint);
        }

        const typedPoint = event.inputType === "insertText" && event.data === ".";
        applyAmount(value, cursor, typedPoint);
    }

    // Clean up the text, format it as pounds and pence, and report the result.
    function applyAmount(text, cursor, typedPoint = false) {
        const pasted = cursor === undefined;
        const value = text.replace(/[^0-9.]/g, "");
        if (pasted && !/[0-9]/.test(value)) {
            onEdit("Enter an amount that contains digits");
            return;
        }

        // Use the first point as the decimal separator. Ignore later points
        // before cutting the pence to two digits.
        const [whole, ...decimalParts] = value.split(".");
        const pounds = (whole.replace(/^0+/, "") || "0").slice(0, maxLength - 3);
        const pence = decimalParts.join("").slice(0, 2).padEnd(2, "0");
        const formatted = pounds + "." + pence;

        // After typing a point, put the cursor just after the decimal separator.
        // For other edits, keep it near the edit or use the end after cleanup.
        if (pasted || input.value !== formatted) {
            input.value = formatted;
            let position = formatted.length;
            if (typedPoint) {
                position = pounds.length + 1;
            } else if (!pasted && text === value && decimalParts.length <= 1) {
                position = Math.max(0, Math.min(cursor + pounds.length - whole.length, formatted.length));
            }
            input.setSelectionRange(position, position);
        }
        previous = formatted;
        onEdit();
    }

    input.addEventListener("input", normalize);
    input.addEventListener("compositionend", normalize);
}

// Give callers whole pence for exact comparisons. For example, 25.24 becomes 2524.
function currencyInputPence(input) {
    if (!/^\d+\.\d{2}$/.test(input.value)) return null;
    return BigInt(input.value.replace(".", ""));
}

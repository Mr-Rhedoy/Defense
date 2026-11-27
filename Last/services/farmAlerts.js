const { load, save } = require('../db');
const { logDays, opProfit } = require('../public/calc');
const { sendEmail, isEmailConfigured } = require('./emailService');

const TIME_ZONE = 'Asia/Dhaka';
const VACCINE_REMINDER_DAYS = [7, 3, 1, 0];
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

let running = false;

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[char]));
}

// Bangladesh local date, even if hosting server uses UTC.
function todayInDhaka(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(date);

    const values = Object.fromEntries(
        parts.map(part => [part.type, part.value])
    );

    return `${values.year}-${values.month}-${values.day}`;
}

function parseDateOnly(value) {
    if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) return null;

    const [year, month, day] = value.split('-').map(Number);
    const timestamp = Date.UTC(year, month - 1, day);
    const parsed = new Date(timestamp);

    if (
        parsed.getUTCFullYear() !== year ||
        parsed.getUTCMonth() !== month - 1 ||
        parsed.getUTCDate() !== day
    ) return null;

    return timestamp;
}

function daysUntil(dueDate, todayDate) {
    const due = parseDateOnly(dueDate);
    const today = parseDateOnly(todayDate);

    if (due === null || today === null) return null;

    return Math.round((due - today) / 86400000);
}

function displayDate(date) {
    if (parseDateOnly(date) === null) {
        return String(date || '');
    }

    const [year, month, day] = date.split('-');

    return `${day}/${month}/${year}`;
}

function ownerOf(db, animal) {
    const firstUser = db.users.find(
        user => (user.role || 'user') === 'user'
    );

    return animal.owner || (firstUser && firstUser.username);
}

// Existing operating-loss alerts remain functional.
function getOperatingLossAlerts(animals) {
    const alerts = [];

    for (const animal of animals) {
        if (animal.status !== 'active') continue;

        const safeAnimal = {
            ...animal,
            logs: Array.isArray(animal.logs)
                ? animal.logs
                : []
        };

        if (
            logDays(safeAnimal) >= 4 &&
            opProfit(safeAnimal) < 0
        ) {
            alerts.push({
                title: 'Operating loss alert',
                detail: `${animal.id}: recorded milk income is lower than recorded operating expenses.`
            });
        }
    }

    return alerts;
}

// Check whether this exact reminder was already sent.
function hasReminderBeenSent(animal, dueDate, daysBefore) {
    const history = Array.isArray(
        animal.vaccineReminderHistory
    )
        ? animal.vaccineReminderHistory
        : [];

    return history.some(item =>
        item &&
        item.dueDate === dueDate &&
        item.daysBefore === daysBefore
    );
}

function reminderContent(daysBefore) {
    if (daysBefore === 7) {
        return {
            subjectLabel: '7 days left',
            title: 'Vaccination reminder: 7 days left',
            message: 'The scheduled vaccination date is 7 days away. Please prepare for the vaccination.'
        };
    }

    if (daysBefore === 3) {
        return {
            subjectLabel: '3 days left',
            title: 'Vaccination reminder: 3 days left',
            message: 'The scheduled vaccination date is only 3 days away. Please make the necessary arrangements.'
        };
    }

    if (daysBefore === 1) {
        return {
            subjectLabel: '1 day left',
            title: 'Vaccination reminder: tomorrow',
            message: 'The vaccination is scheduled for tomorrow. Please be ready.'
        };
    }

    return {
        subjectLabel: 'Due today',
        title: 'Vaccination is due today',
        message: 'Today is the scheduled vaccination date. Please arrange the vaccination and update the animal record afterward.'
    };
}

// Send one individual vaccination email.
async function sendVaccineReminder(
    user,
    animal,
    daysBefore
) {
    const dueDate = animal.nextVaccine;
    const content = reminderContent(daysBefore);

    const safeUsername = escapeHtml(user.username);
    const safeAnimalId = escapeHtml(animal.id);
    const dateLabel = displayDate(dueDate);

    const text = [
        'Smart-Agro Vaccination Reminder',
        '',
        `Hello ${user.username},`,
        content.message,
        '',
        `Animal ID: ${animal.id}`,
        `Vaccination date: ${dateLabel}`,
        `Reminder: ${content.subjectLabel}`,
        '',
        'Please open Smart-Agro to review and update this animal record.'
    ].join('\n');

    const html = `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#f3f7f4;font-family:Arial,sans-serif;color:#17231c">
  <div style="max-width:560px;margin:auto;background:#fff;border-radius:16px;padding:28px;border:1px solid #e2ebe4">
    <div style="font-size:13px;font-weight:700;letter-spacing:1px;color:#15803d">SMART-AGRO</div>

    <h2 style="margin:12px 0;color:#173d2b">
      ${content.title}
    </h2>

    <p>Hello ${safeUsername},</p>
    <p>${content.message}</p>

    <div style="margin:22px 0;padding:18px;background:#effaf2;border-radius:12px">
      <div style="font-size:12px;color:#52705d">ANIMAL ID</div>
      <div style="font-size:22px;font-weight:700;margin:5px 0 14px">
        ${safeAnimalId}
      </div>

      <div style="font-size:12px;color:#52705d">
        SCHEDULED VACCINATION DATE
      </div>

      <div style="font-size:18px;font-weight:700;margin-top:5px">
        ${escapeHtml(dateLabel)}
      </div>
    </div>

    <p>Please open Smart-Agro to review and update this animal's vaccination record.</p>

    <p style="margin-top:26px;color:#6b7b70;font-size:12px">
      This is an automatic reminder from Smart-Agro.
    </p>
  </div>
</body>
</html>`;

    await sendEmail({
        to: user.email,
        subject: `Smart-Agro: ${content.subjectLabel} – ${animal.id}`,
        text,
        html
    });
}

// Existing daily operating-loss email.
async function sendOperatingLossDigest(
    user,
    alerts,
    today
) {
    const rows = alerts.map(alert =>
        `<li style="margin:8px 0"><strong>${escapeHtml(alert.title)}:</strong> ${escapeHtml(alert.detail)}</li>`
    ).join('');

    const text = `Smart-Agro Farm Alerts

${alerts.map(alert =>
        `${alert.title}: ${alert.detail}`
    ).join('\n')}

Please open Smart-Agro to review your farm records.`;

    const html = `<!doctype html>
<html>
<body style="font-family:Arial,sans-serif;background:#f4f7f5;padding:24px;color:#17231c">
  <div style="max-width:600px;margin:auto;background:#fff;border-radius:14px;padding:28px">
    <h2 style="color:#15803d">Smart-Agro Farm Alerts</h2>
    <p>Hello ${escapeHtml(user.username)}, here is your farm alert summary for ${today}.</p>
    <ul>${rows}</ul>
    <p>Please open Smart-Agro to review your farm records.</p>
  </div>
</body>
</html>`;

    await sendEmail({
        to: user.email,
        subject: `Smart-Agro farm alerts – ${today}`,
        text,
        html
    });
}

async function sendFarmAlerts() {
    if (running || !isEmailConfigured()) return;

    running = true;

    try {
        const db = load();
        const today = todayInDhaka();

        const users = db.users.filter(user =>
            (user.role || 'user') === 'user' &&
            user.isActive !== false &&
            user.emailVerified === true &&
            typeof user.email === 'string' &&
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)
        );

        for (const user of users) {
            const animals = db.animals.filter(
                animal => ownerOf(db, animal) === user.username
            );

            // Individual reminders for each animal.
            for (const animal of animals) {
                if (
                    animal.status !== 'active' ||
                    !animal.nextVaccine
                ) continue;

                const daysRemaining = daysUntil(
                    animal.nextVaccine,
                    today
                );

                if (
                    !VACCINE_REMINDER_DAYS.includes(daysRemaining)
                ) continue;

                if (
                    hasReminderBeenSent(
                        animal,
                        animal.nextVaccine,
                        daysRemaining
                    )
                ) continue;

                try {
                    await sendVaccineReminder(
                        user,
                        animal,
                        daysRemaining
                    );

                    if (
                        !Array.isArray(
                            animal.vaccineReminderHistory
                        )
                    ) {
                        animal.vaccineReminderHistory = [];
                    }

                    animal.vaccineReminderHistory.push({
                        dueDate: animal.nextVaccine,
                        daysBefore: daysRemaining,
                        sentAt: new Date().toISOString()
                    });

                    // Save after every successful email.
                    save(db);

                    console.log(
                        `Vaccination reminder (${daysRemaining} day(s) before) sent to ${user.email} for ${animal.id}.`
                    );

                } catch (error) {
                    console.error(
                        `Could not send vaccination reminder to ${user.email} for ${animal.id}:`,
                        error.message
                    );
                }
            }

            // Keep the existing daily operating-loss digest.
            // Vaccination reminders are sent separately above.
            if (user.lastFarmAlertEmailDate !== today) {
                const lossAlerts =
                    getOperatingLossAlerts(animals);

                if (lossAlerts.length) {
                    try {
                        await sendOperatingLossDigest(
                            user,
                            lossAlerts,
                            today
                        );

                        user.lastFarmAlertEmailDate = today;
                        user.lastFarmAlertEmailAt =
                            new Date().toISOString();

                        save(db);

                        console.log(
                            `Farm loss alert email sent to ${user.email}.`
                        );

                    } catch (error) {
                        console.error(
                            `Could not send farm alerts to ${user.email}:`,
                            error.message
                        );
                    }
                }
            }
        }

    } catch (error) {
        console.error(
            'Farm alert scheduler error:',
            error.message
        );

    } finally {
        running = false;
    }
}

function startFarmAlertScheduler() {
    if (!isEmailConfigured()) {
        console.warn(
            'Email alerts are disabled until GMAIL_USER and GMAIL_APP_PASSWORD are set in .env.'
        );
        return;
    }

    // First check after startup, then every hour.
    setTimeout(() => sendFarmAlerts(), 15000);

    setInterval(
        () => sendFarmAlerts(),
        CHECK_INTERVAL_MS
    );

    console.log(
        'Farm email alert scheduler started (checks every hour; Dhaka time).'
    );
}

module.exports = {
    sendFarmAlerts,
    startFarmAlertScheduler
};
# Leaving Google or Apple

[Version française](quitter.md)

For now: **calendars and contacts**. Hearthold does not connect to your account: you download the official export, the box puts it away.

## 1. Ask for the export

| From | How |
|---|---|
| Google, calendars and contacts | [Google Takeout](https://takeout.google.com): deselect all, then select only **Calendar** and **Contacts** (vCard format). Choose **.zip**, not .tgz. The link expires after about 7 days ([Google help](https://support.google.com/accounts/answer/3024190)) |
| Google, calendars only | On a computer, Google Calendar → Settings → Import & export → **Export**: a .zip ([Google help](https://support.google.com/calendar/answer/37111)) |
| Apple, contacts | On [iCloud.com](https://www.icloud.com/contacts), Contacts → select all → **Export vCard**: a .vcf ([Apple help](https://support.apple.com/108306)) |
| Apple, calendars, with a Mac | Calendar → choose the calendar → File → Export → **Export**: one .ics for each calendar |
| Apple, without a Mac | [privacy.apple.com](https://privacy.apple.com) → get a copy of your data: contacts and calendars as .vcf and .ics ([Apple help](https://support.apple.com/102208)) |

Apple also describes a way that makes the calendar **public** while it is copied: we advise against it.

## 2. Add it to the box

Copy the file to the machine of the box (USB stick, or `scp`), then:

```sh
sudo box import takeout.zip
```

Several files at once: `sudo box import calendars.zip contacts.vcf`.

The command **shows first** what it found, for each calendar, with the dates and what it leaves aside. It asks, adds, then **counts again on the box** and names what did not arrive.

**From a phone or a computer of the household**, without copying a file to the box: `sudo box import on`, then, on the screen of the household, House tab → **Moving in**. The page says what to ask for and where. You choose the file, the box puts everything away by itself, then says what did not arrive. For a month, "Undo" takes back at once what a file brought, except what somebody edited since. When you are done: `sudo box import off`.

- Off by default. Only devices connected for the whole household see it, not those of a member.
- 60 MB at most, one at a time. The file stays in memory while it is added (30 minutes at most when nothing happens), never on the disk.
- You can close the page while it adds. It is slow: in our trial, 500 events took a little over a minute. If the box restarts, give the same file: it goes on from there.
- The box uses a calendar account of its own, which writes only in the calendars and contacts brought this way, never in yours.
- On a box open to the Internet (`--public`), this is refused: use the command.

In both cases:

- Each calendar arrives in a calendar of its own, with the same name, and contacts in an address book « Contacts ». Your calendars already on the box are not touched.
- **Running it again makes no duplicate**: what is already there is left as it is, even if you changed it since.
- Nothing you had is deleted, on the box or at Google or Apple. The file is not sent anywhere outside the box.

Good to know:

- an event deleted from the box comes back if you run it again with an export that holds it;
- a contact without an identifier, changed there between two exports, arrives a second time beside the first;
- a contact photo given as a link stays at Google: it may disappear with the account, and a phone that shows it may ask Google for it;
- an invitation to a single date of a series becomes a simple event;
- the whole household sees these calendars and contacts: they arrive in the household account.

## 3. Before closing the former account

1. Connect a phone (`sudo box pair`) and look: next week, a birthday, a contact.
2. Turn off the synchronisation of the former account on the phones. Otherwise each appointment shows twice.
3. Make a backup (`sudo box backup`), and keep the export file in a safe place.
4. Wait a few weeks. Deleting at Google or Apple is your decision: the box never does it.

## What was not verified

The formats come from the help pages of Google and Apple, read on 25/12/2026. The tests were made with **invented** exports, not with a real account. We found no official description of the exact layout of the archives: if the box says that it leaves files aside, read that line. An archive inside the archive is not opened: extract it, then give it in turn.

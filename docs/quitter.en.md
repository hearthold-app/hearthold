# Leaving Google or Apple

[Version française](quitter.md)

For now: **calendars, contacts** and **Google photos**. Hearthold does not connect to your account: you download the official export, the box puts it away.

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
- 60 MB at most, and 64 MB of calendars and contacts once the archive is opened, so as not to take the memory of the box. Above that, copy the file to the box and run `sudo box import FILE` (200 MB at most, 256 MB once opened).
- One at a time. The file stays in memory while it is added (30 minutes at most when nothing happens), never on the disk.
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

## Google Photos

`sudo box import photos` brings a Google Photos export into Immich, with albums, dates and places.

1. On [Google Takeout](https://takeout.google.com), deselect all, then select only **Google Photos**. Choose **.zip** and archives of **50 GB**. Download **all** the archives, without extracting them.
2. Put them in one folder: on the box, or on a USB disk plugged into the box. 100 GB do not go through a phone.
3. Run, with the path of that folder:

```sh
sudo box import photos /media/disk/takeout
```

The box counts the photos, reports an archive missing in the middle of the series, checks the room, then asks. Expect about 1.2 times the size of the photos, plus 5 GB, on top of the export itself if it is on the same disk.

Adding can take hours. If it is cut, **the same command goes on from there**. The backup of the night still runs: the import stops, makes way, then goes on. An update or a restoration is refused until the end.

At the end, the box reads **each file of the export** again and checks by its content that it is in Immich. It names what did not arrive, what was in the bin of Google (left aside) and the photos without a description from Google, whose date may be wrong.

- **In which account?** The one of the household. For the one of a person: in Immich, their account → API keys → new key with all permissions, saved in a file, then `sudo box import photos --key-file key.txt FOLDER`. Delete the key and the file afterwards.
- **Before deleting anything at Google**, compare with the number of photos Google shows. The box sees the export, not your account, and an export can be incomplete.
- The program that links the photos to their descriptions is [immich-go](https://github.com/simulot/immich-go) (free software, AGPL-3.0), of a fixed and checked version, downloaded from GitHub at the time of the import. For the account of the household, it receives a temporary key, without the right to delete.

Tried with small invented exports and Immich 4.0.1. **Not tried yet**: a real export, tens of thousands of photos, bursts, a Raspberry Pi. Photos of iCloud are not supported.

## What was not verified

The formats come from the help pages of Google and Apple, read on 25/12/2026. The tests were made with **invented** exports, not with a real account. We found no official description of the exact layout of the archives: if the box says that it leaves files aside, read that line. An archive inside the archive is not opened: extract it, then give it in turn.

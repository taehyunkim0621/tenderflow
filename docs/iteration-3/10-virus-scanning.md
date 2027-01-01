# Virus scanning

Status: **deferred** on 2 January 2027: no free hosted scanner found covers 50 MB files. Revisit
before real companies share files. Prices checked that day.

## The problem

People upload files that other companies download. Today we check that a file is the type its
name says (a ".pdf" really is a PDF). A real PDF or Word file can still carry malware.

## Where it goes

Every upload already passes one gate, `checkUploadedFile` in `lib/files/check.ts`: tender
documents, quote attachments, company documents, logos and proposal files. A file that fails is
deleted, and the database refuses a file that has not passed. Scanning is one more check there.

```text
upload -> is it the type it claims? -> is it free of malware? -> recorded -> usable
                    no: deleted                 no: deleted
```

So: no new table, no "waiting to be scanned" status, and no change to downloads.

## Rules

- A file with malware is deleted and the uploader is told it was rejected.
- If the scanner is down or too slow, the upload is refused with "try again". Nothing is let
  through unscanned.
- The scanner sits behind one function (`lib/files/scan.ts`), so changing provider changes
  only that file.
- With no scanner set up, uploads work as they do today, and nothing on screen claims a file
  was scanned.
- Files uploaded before this is switched on are not scanned.

## Which scanner

Our limit is 50 MB a file. No free plan found covers that.

| Option | Price a month | Largest file | Where files go | After scanning |
|---|---|---|---|---|
| Cloudmersive Basic | US$19.99 (10,000 scans) | 1 GB (virus API limit to confirm) | US or Canada | Says not kept |
| Scanii Basic | US$49 (1,000 files) | 2 GB | Can be Australia | Deleted; result kept up to 400 days |
| attachmentAV | EUR 49 (50,000 scans) | not stated | Can be Australia; a file fingerprint may leave | Deleted |
| Our own ClamAV server | a server with a few GB of memory | our choice | stays with us | ours to run and update |
| Cloudmersive free | US$0 (600 scans) | 3.5 MB, too small | US | Says not kept |

These are the providers' own claims. Read their terms before sending real files.
VirusTotal is ruled out: it shares uploaded files with others, and its free API is not for
commercial use.

Sources: [Cloudmersive](https://cloudmersive.com/pricing-small-business),
[Scanii](https://scanii.com/pricing),
[attachmentAV](https://attachmentav.com/pricing/virus-malware-scan-api/).

## Do we need this yet?

Not to learn or test. Yes before real companies share files.

**Recommended:** build the gate now with a stand-in scanner that only rejects the
[EICAR test file](https://www.eicar.org/download-anti-malware-testfile/), a harmless string
that scanners agree to treat as a virus. Choose and pay for a real one before inviting real
companies. The stand-in protects nobody, so it is for local testing only and stays off on the
live site.

For the real one, **Scanii** if files must stay in Australia; **Cloudmersive** if price matters
more.

## Build order

1. `scan.ts` with the stand-in, and the call from the gate. Test each kind of upload.
2. Later, with an account: the real provider, its key as a secret setting, and a check that a
   50 MB file finishes within Vercel's time limit.

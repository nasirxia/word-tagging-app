# WordTagging

Review words in listing titles on your phone. The app works offline after setup and exchanges CSVs with the terminal reviewer.

**[Open WordTagging](https://nasirxia.github.io/word-tagging-app/)**

## Set up on iPhone

1. Open the app link in Safari. Tap **Share → Add to Home Screen**, enable **Open as Web App**, then tap **Add**.
2. Launch the new icon while online. Wait for **Offline ready** before traveling. Use this icon for every session because a Safari tab has separate storage.
3. Tap **Import CSV** and choose a complete sample from Files or Dropbox. After importing, the phone can work without the Mac or an internet connection.

## Review a title

Tap each word you want to label, then tap a topic. You can apply multiple topics to the same selection. Tapping a word after applying a topic starts a new selection. Tap a topic again to remove it. **Clear** clears the selection and **Undo** reverses your latest topic edit on the current title.

| Sample | Titles | Topics to review |
| --- | ---: | --- |
| Random | 350 | Location, Size, View, Amenity, Type, Vibe, Price, PropCond |
| Enriched | 200 | Price and PropCond (property condition) on every title |

**Save & next** confirms the whole title. A marked word gets 1 for that topic. All other applicable labels become 0, even on a title with no selections. **Skip** leaves the title blank for later. In the enriched sample the six other topics always stay blank.

The app saves each confirmation and skip on this device. Reopen it to resume pending titles before skipped ones. Tap **WordTagging** at the top to switch samples. Importing a second copy of the same kind requires confirmation and replaces that local copy.

## Transfer your work

```mermaid
flowchart TD
    sampler(["sample_topics.py"]) --> sample[("Sample CSV")]
    sample --> terminal(["Terminal<br/>annotate_topics.py"])
    sample -->|Manual import| phone(["iPhone<br/>WordTagging"])
    terminal --> labels[("Annotated CSV")]
    phone -->|Manual export| labels
```

Tap **Export** after each session. On iPhone, choose **Save to Files**, then Dropbox or **On My iPhone** for an offline backup. Browsers without file sharing download the CSV. Confirm your last title before exporting to include its edits.

Keep the latest copy on one device at a time. To resume in the terminal, back up the previous file and put the export in its place with the original name, `topic_random_prompt3.csv` or `topic_enriched_prompt3.csv`. To return to the phone, import the latest terminal copy. The app does not merge changes or sync automatically.

The app stores progress in the browser on the device. Clearing site data or deleting the app can erase your work. The website receives no sample or label data. Keep CSVs out of this public repository.

## Deployment

GitHub Actions publishes only `mobile_app/` to GitHub Pages on pushes to `main`. No build or external libraries are required. When changing cached files, bump the cache version in `mobile_app/sw.js`. To pick up an update, close the app and reopen it online.

To preview locally, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory mobile_app` and visit [localhost](http://127.0.0.1:8000/).

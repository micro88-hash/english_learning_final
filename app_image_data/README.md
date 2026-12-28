# LolaSpeak app images

Every picture the LolaSpeak app shows, as it ships in the app (2026-12-28). People in photos are drawn as simple
flat avatars.

```
content_pack/            pictures of the content pack (OBB, obb/content/ in the project)
  media/<table>/<column>/  content pictures, one folder per database table and column
                           e.g. journey_section_info_info/image = the Journey section collages
  achievements/            achievement badges
  first_launch/            first-launch questionnaire pictures
  language_test/           level test pictures
app_resources/           drawables and launcher icons of the APK (app/src/main/res)
```

A file name is the row id of the table, for example `media/journey_section_info_info/image/image_35.webp` is the
picture of row 35. Files that show the same picture are stored once: rows of other tables point to the same file.

# Sample band data

Both files list the same 24 **fictional** bands, exported in two different shapes, to test the column-mapping import (requirement A1 and the Registration data sources section of `documentation/spec.md`).

| File | Imitates | ID column | Name | Section | Youth flag |
| --- | --- | --- | --- | --- | --- |
| `bands-google-sheet.csv` | The organisers' current Google Sheet | `Ref` | `Band name` | `Section` | `Youth` (Yes/No) |
| `bands-civicrm.csv` | A CiviCRM contact export | `Contact ID` | `Organization Name` | `Whit Friday Section` | `Youth Band` (1/0) |

The extra columns (contacts, children and chaperone counts, postcodes) are there deliberately: the import must ignore them and never store them.

Some names include an apostrophe, an ampersand and non-English letters (St Agnes' Boys' Band, Ridgeway & District Band, Musikverein Bärenwil, Ølstad Brass), because real entries do. Email addresses use reserved example domains and phone numbers use Ofcom's drama range.

Real registration exports must never be committed. Save them as `*.real.csv` or under `data/private/`, both of which are gitignored.

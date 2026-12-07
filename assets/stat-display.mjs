// UI only: keep incomplete FIFA stoppage-inclusive minutes in source data.
// Enable the field after the coverage audit; use the short label "시간".
import {statFields} from "./archive.mjs?v=20261205-stability";
const {officialMinutesIncludingStoppage: hiddenFifaMinutes, ...completeFields} = statFields;
export const visibleStatFields = {...completeFields, minutes:"시간"};

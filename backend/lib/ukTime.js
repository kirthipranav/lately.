//Helper functions to configure UK dates using imported luxon library

const { DateTime } = require("luxon")
const UK = "Europe/London"

//Calendar date, read moment and keep only YYYY-MM-DD
const ukDateOf = (date) => DateTime.fromJSDate(date, {zone: UK}).toISODate();

// Takes a UK date and a UK clock time (e.g. "2026-06-17", 9)
// and returns the matching moment as a JS Date (stored in UTC)
const ukTimeToUtc = (ukDate, hour, minute = 0) =>  
  DateTime.fromISO(ukDate, { zone: UK }) 
    .set({ hour, minute })              
    .toUTC()                            
    .toJSDate();    

//Returns date n days after given, to create event for tomorrow
const addDays = (ukDate, days) =>
  DateTime.fromISO(ukDate, { zone: UK }) 
    .plus({ days })                    
    .toISODate();                       

module.exports = { ukDateOf, ukTimeToUtc, addDays };
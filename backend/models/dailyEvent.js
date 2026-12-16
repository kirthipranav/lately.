const mongoose = require("mongoose");



const DailyEventSchema = new mongoose.Schema({
    date: {},
    opensAt: {},
    deadline: {}

})

module.exports = DailyEventSchema
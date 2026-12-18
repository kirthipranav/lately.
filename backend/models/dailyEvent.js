const mongoose = require("mongoose");



const DailyEventSchema = new mongoose.Schema({
    ukDate: {type: String, required: true, unique: true, match: /^\d{4}-\d{2}-\d{2}$/},
    opensAt: {type: Date, required: true, index: true},
    deadlineAt: {
      type: Date,
      required: true,
      validate: {
        validator: function (value) {
          return value > this.opensAt;
        },
        message: "Deadline must be after the event opens",
      },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("DailyEvent", DailyEventSchema);
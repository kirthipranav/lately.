const mongoose = require("mongoose");


//Creates a vote Schemea for the MongoDB, so the database can keep track of voters on each post
//Each voter is identified by a unique id, and each voter is also link to the option they voted for
//Option is used as an index for the options array object in the PollSchema
const VoteSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    option: { type: Number, required: true },
}, {_id: false})

module.exports = VoteSchema
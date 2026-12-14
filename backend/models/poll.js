const mongoose = require("mongoose");
const VoteSchema = require("./votes")




//Creates a option Schemea for the MongoDB, so the database can store what options are in a poll
//Each option in a poll has text and a number of votes
const optionSchema = new mongoose.Schema({ 
        text: { type: String}, 
        votes: { type: Number, default: 0 } 
        })
        
//Creates a schemea for the MongoDB for each poll, this poll Schema is then passed into each post when a poll is created in a post
const PollSchema = new mongoose.Schema({
    question: { type: String, required: true, maxLength: 300 },
    options: {
        //options object stores a list of optionSchema's and has a validator to check if there are at least two options to vote for
        // or no more than four options
        type: [optionSchema], 
        validate:{ 
            validator: (opt) => Array.isArray(opt) && (2 <= opt.length && opt.length <= 4), 
            message: "There must be between 2 to 4 options"
            },

    },
    
    closesAt: {type: Date, default: () => new Date(Date.now() + 24 * 60 * 60 * 1000), required: true},
    voters: {type: [VoteSchema]}
});

// exporting PollSchema is it can be passed into the postSchema
module.exports = PollSchema;

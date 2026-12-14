

function extractHashtags(content){
    const hashtags = /(?<=#)([a-zA-Z0-9]+)/g;
    const tags = content.match(hashtags) || []
    return [...new Set(tags)]
}


function tagMiddleware(req, res, next){
    const content = req.body.content
    if (content === undefined && req.body.resharedPostId) {
        req.body.tags = []
        return next()
    }
    if (typeof content !== "string") {
        return res.status(400).json({message: "Content must be a string"})
    }

    req.body.tags = extractHashtags(content)
    next()
}

module.exports = { tagMiddleware }
